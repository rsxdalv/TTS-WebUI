//go:build windows

package vramsrc

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

// The performance counter "GPU Process Memory" (Windows 10 1709+, WDDM) lists
// the dedicated video memory of every process, one instance per process and
// adapter: "pid_1234_luid_0x..._phys_0". It is read through PDH, which every
// Windows has; no program is started.

var (
	pdh                  = windows.NewLazySystemDLL("pdh.dll")
	procOpenQuery        = pdh.NewProc("PdhOpenQueryW")
	procAddEnglish       = pdh.NewProc("PdhAddEnglishCounterW")
	procCollect          = pdh.NewProc("PdhCollectQueryData")
	procGetFormattedList = pdh.NewProc("PdhGetFormattedCounterArrayW")
	procCloseQuery       = pdh.NewProc("PdhCloseQuery")
)

const (
	pdhFmtLarge      = 0x00000400
	pdhMoreData      = 0x800007D2
	gpuProcessMemory = `\GPU Process Memory(*)\Dedicated Usage`
)

// pdhItem is PDH_FMT_COUNTERVALUE_ITEM_W for PDH_FMT_LARGE: the instance name,
// then the value (a status and an int64).
type pdhItem struct {
	name   *uint16
	status uint32
	value  int64
}

func processVRAM(_ context.Context, _ Runner) (map[int]float64, error) {
	var query uintptr
	if r, _, _ := procOpenQuery.Call(0, 0, uintptr(unsafe.Pointer(&query))); r != 0 {
		return nil, fmt.Errorf("PdhOpenQuery: 0x%x", r)
	}
	defer procCloseQuery.Call(query)

	path, err := windows.UTF16PtrFromString(gpuProcessMemory)
	if err != nil {
		return nil, err
	}
	var counter uintptr
	if r, _, _ := procAddEnglish.Call(query, uintptr(unsafe.Pointer(path)), 0, uintptr(unsafe.Pointer(&counter))); r != 0 {
		return nil, fmt.Errorf("the GPU Process Memory counter is not available: 0x%x", r)
	}
	if r, _, _ := procCollect.Call(query); r != 0 {
		return nil, fmt.Errorf("PdhCollectQueryData: 0x%x", r)
	}

	var size, count uint32
	r, _, _ := procGetFormattedList.Call(counter, pdhFmtLarge, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), 0)
	if r != pdhMoreData {
		if r == 0 && count == 0 {
			return map[int]float64{}, nil
		}
		return nil, fmt.Errorf("PdhGetFormattedCounterArray: 0x%x", r)
	}
	buf := make([]byte, size)
	if r, _, _ := procGetFormattedList.Call(counter, pdhFmtLarge, uintptr(unsafe.Pointer(&size)), uintptr(unsafe.Pointer(&count)), uintptr(unsafe.Pointer(&buf[0]))); r != 0 {
		return nil, fmt.Errorf("PdhGetFormattedCounterArray: 0x%x", r)
	}
	items := unsafe.Slice((*pdhItem)(unsafe.Pointer(&buf[0])), count)
	out := map[int]float64{}
	for _, it := range items {
		if it.status != 0 && it.status != 1 { // PDH_CSTATUS_VALID_DATA, NEW_DATA
			continue
		}
		if pid, ok := instancePID(windows.UTF16PtrToString(it.name)); ok {
			out[pid] += float64(it.value) / (1024 * 1024)
		}
	}
	return out, nil
}

// instancePID reads the pid of "pid_1234_luid_0x..._phys_0".
func instancePID(name string) (int, bool) {
	rest, ok := strings.CutPrefix(name, "pid_")
	if !ok {
		return 0, false
	}
	digits, _, _ := strings.Cut(rest, "_")
	pid, err := strconv.Atoi(digits)
	return pid, err == nil
}

// parentMap is the parent of every running process.
func parentMap() (map[int]int, error) {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return nil, err
	}
	defer windows.CloseHandle(snap)
	var pe windows.ProcessEntry32
	pe.Size = uint32(unsafe.Sizeof(pe))
	out := map[int]int{}
	for err = windows.Process32First(snap, &pe); err == nil; err = windows.Process32Next(snap, &pe) {
		out[int(pe.ProcessID)] = int(pe.ParentProcessID)
	}
	if err != windows.ERROR_NO_MORE_FILES {
		return out, err
	}
	return out, nil
}
