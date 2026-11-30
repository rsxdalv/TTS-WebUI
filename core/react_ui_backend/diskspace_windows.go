package react_ui_backend

import "golang.org/x/sys/windows"

// diskSpace is the free and total space of the volume that holds dir.
func diskSpace(dir string) (free, total uint64, ok bool) {
	p, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return 0, 0, false
	}
	var avail, totalFree uint64
	if windows.GetDiskFreeSpaceEx(p, &avail, &total, &totalFree) != nil {
		return 0, 0, false
	}
	return avail, total, true
}
