package basicpitch

import (
	"errors"
	"fmt"
	"runtime"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// The ONNX Runtime C API, called without cgo. OrtApi is a table of function pointers
// that only grows at its end; these are positions in it (onnxruntime_c_api.h).
const (
	apiGetErrorMessage                = 2
	apiCreateEnv                      = 3
	apiCreateSession                  = 7
	apiRun                            = 9
	apiCreateSessionOptions           = 10
	apiSetIntraOpNumThreads           = 24
	apiCreateTensorWithDataAsOrtValue = 49
	apiGetTensorMutableData           = 51
	apiGetTensorShapeElementCount     = 64
	apiGetTensorTypeAndShape          = 65
	apiCreateCpuMemoryInfo            = 69
	apiReleaseEnv                     = 92
	apiReleaseStatus                  = 93
	apiReleaseMemoryInfo              = 94
	apiReleaseSession                 = 95
	apiReleaseValue                   = 96
	apiReleaseTensorTypeAndShapeInfo  = 99
	apiReleaseSessionOptions          = 100

	apiVersion   = 14 // the oldest that has all of the above with today's meaning
	tensorFloat  = 1  // ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT
	arenaAlloc   = 1  // OrtArenaAllocator
	memDefault   = 0  // OrtMemTypeDefault
	warningLevel = 2  // ORT_LOGGING_LEVEL_WARNING
)

// The names in basic-pitch's nmp.onnx.
const (
	inputName   = "serving_default_input_2:0"
	noteName    = "StatefulPartitionedCall:1"
	onsetName   = "StatefulPartitionedCall:2"
	contourName = "StatefulPartitionedCall:0"
)

// ptr reads a C pointer the runtime returned. C memory is not the garbage collector's.
func ptr(p uintptr) unsafe.Pointer { return *(*unsafe.Pointer)(unsafe.Pointer(&p)) }

type ort struct {
	table *[apiReleaseSessionOptions + 1]uintptr
}

// call runs an API function that returns an OrtStatus (nil = fine). The directive puts
// what its arguments point at on the heap: an address of a stack variable would go stale
// if the stack moved between the conversion to uintptr and the call.
//
//go:uintptrescapes
func (o ort) call(fn int, args ...uintptr) error {
	status, _, _ := syscall.SyscallN(o.table[fn], args...)
	if status == 0 {
		return nil
	}
	msg, _, _ := syscall.SyscallN(o.table[apiGetErrorMessage], status)
	err := errors.New("onnxruntime: " + windows.BytePtrToString((*byte)(ptr(msg))))
	o.release(apiReleaseStatus, status)
	return err
}

func (o ort) release(fn int, v uintptr) {
	if v != 0 {
		syscall.SyscallN(o.table[fn], v)
	}
}

// Open loads the runtime library at its full path (Windows has an older onnxruntime.dll
// of its own in System32) and the model. The second result frees the model.
func Open(library, model string, threads int) (Model, func(), error) {
	h, err := windows.LoadLibraryEx(library, 0, windows.LOAD_WITH_ALTERED_SEARCH_PATH)
	if err != nil {
		return nil, nil, fmt.Errorf("loading %s: %w", library, err)
	}
	getBase, err := windows.GetProcAddress(h, "OrtGetApiBase")
	if err != nil {
		return nil, nil, fmt.Errorf("%s is not an ONNX Runtime library: %w", library, err)
	}
	base, _, _ := syscall.SyscallN(getBase)
	getAPI := *(*uintptr)(ptr(base)) // OrtApiBase.GetApi
	table, _, _ := syscall.SyscallN(getAPI, apiVersion)
	if table == 0 {
		return nil, nil, fmt.Errorf("%s is too old an ONNX Runtime", library)
	}
	o := ort{(*[apiReleaseSessionOptions + 1]uintptr)(ptr(table))}

	var env, options, session, memory uintptr
	closeAll := func() {
		o.release(apiReleaseMemoryInfo, memory)
		o.release(apiReleaseSession, session)
		o.release(apiReleaseSessionOptions, options)
		o.release(apiReleaseEnv, env)
	}
	fail := func(err error) (Model, func(), error) { closeAll(); return nil, nil, err }
	logID := append([]byte(Command), 0)
	if err := o.call(apiCreateEnv, warningLevel, uintptr(unsafe.Pointer(&logID[0])), uintptr(unsafe.Pointer(&env))); err != nil {
		return fail(err)
	}
	if err := o.call(apiCreateSessionOptions, uintptr(unsafe.Pointer(&options))); err != nil {
		return fail(err)
	}
	if err := o.call(apiSetIntraOpNumThreads, options, uintptr(max(threads, 1))); err != nil {
		return fail(err)
	}
	wide, err := windows.UTF16PtrFromString(model) // ORTCHAR_T is wchar_t on Windows
	if err != nil {
		return fail(err)
	}
	if err := o.call(apiCreateSession, env, uintptr(unsafe.Pointer(wide)), options, uintptr(unsafe.Pointer(&session))); err != nil {
		return fail(err)
	}
	if err := o.call(apiCreateCpuMemoryInfo, arenaAlloc, memDefault, uintptr(unsafe.Pointer(&memory))); err != nil {
		return fail(err)
	}
	return func(window []float32) ([]float32, []float32, []float32, error) {
		return o.run(session, memory, window)
	}, closeAll, nil
}

func (o ort) run(session, memory uintptr, window []float32) (note, onset, contour []float32, err error) {
	// the runtime keeps pointers to these between calls, so they must not move
	var pin runtime.Pinner
	defer pin.Unpin()
	cString := func(s string) *byte {
		b := append([]byte(s), 0)
		pin.Pin(&b[0])
		return &b[0]
	}
	shape := []int64{1, int64(len(window)), 1}
	pin.Pin(&window[0])
	pin.Pin(&shape[0])
	var input uintptr
	if err := o.call(apiCreateTensorWithDataAsOrtValue, memory, uintptr(unsafe.Pointer(&window[0])), uintptr(len(window))*4,
		uintptr(unsafe.Pointer(&shape[0])), uintptr(len(shape)), tensorFloat, uintptr(unsafe.Pointer(&input))); err != nil {
		return nil, nil, nil, err
	}
	defer o.release(apiReleaseValue, input)

	inNames := [1]*byte{cString(inputName)}
	inputs := [1]uintptr{input}
	outNames := [3]*byte{cString(noteName), cString(onsetName), cString(contourName)}
	var outputs [3]uintptr
	if err := o.call(apiRun, session, 0,
		uintptr(unsafe.Pointer(&inNames[0])), uintptr(unsafe.Pointer(&inputs[0])), 1,
		uintptr(unsafe.Pointer(&outNames[0])), 3, uintptr(unsafe.Pointer(&outputs[0]))); err != nil {
		return nil, nil, nil, err
	}
	var values [3][]float32
	for i, v := range outputs {
		if values[i], err = o.floats(v); err != nil {
			break
		}
	}
	for _, v := range outputs {
		o.release(apiReleaseValue, v)
	}
	return values[0], values[1], values[2], err
}

// floats copies a float tensor out of the runtime.
func (o ort) floats(value uintptr) ([]float32, error) {
	var info, count, data uintptr
	if err := o.call(apiGetTensorTypeAndShape, value, uintptr(unsafe.Pointer(&info))); err != nil {
		return nil, err
	}
	defer o.release(apiReleaseTensorTypeAndShapeInfo, info)
	if err := o.call(apiGetTensorShapeElementCount, info, uintptr(unsafe.Pointer(&count))); err != nil {
		return nil, err
	}
	if err := o.call(apiGetTensorMutableData, value, uintptr(unsafe.Pointer(&data))); err != nil {
		return nil, err
	}
	return append([]float32(nil), unsafe.Slice((*float32)(ptr(data)), int(count))...), nil
}
