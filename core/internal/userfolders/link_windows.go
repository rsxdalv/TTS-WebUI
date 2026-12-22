//go:build windows

package userfolders

import (
	"encoding/binary"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func musicDir() (string, error) {
	return windows.KnownFolderPath(windows.FOLDERID_Music, windows.KF_FLAG_DEFAULT)
}

// makeLink makes a directory junction. Unlike a symlink it needs no admin
// rights or developer mode. Its target must be on a local disk.
func makeLink(link, target string) (err error) {
	target, err = filepath.Abs(target)
	if err != nil {
		return err
	}
	subst, err := windows.UTF16FromString(`\??\` + target)
	if err != nil {
		return err
	}
	print, err := windows.UTF16FromString(target)
	if err != nil {
		return err
	}
	// REPARSE_DATA_BUFFER for a mount point: tag, data length, reserved, then
	// offset and length (in bytes, without the NUL) of the two names, then
	// both names with their NULs.
	substLen, printLen := (len(subst)-1)*2, (len(print)-1)*2
	dataLen := 8 + len(subst)*2 + len(print)*2
	buf := make([]byte, 8+dataLen)
	le := binary.LittleEndian
	le.PutUint32(buf[0:], windows.IO_REPARSE_TAG_MOUNT_POINT)
	le.PutUint16(buf[4:], uint16(dataLen))
	le.PutUint16(buf[8:], 0)
	le.PutUint16(buf[10:], uint16(substLen))
	le.PutUint16(buf[12:], uint16(substLen+2))
	le.PutUint16(buf[14:], uint16(printLen))
	off := 16
	for _, name := range [][]uint16{subst, print} {
		for _, c := range name {
			le.PutUint16(buf[off:], c)
			off += 2
		}
	}

	if err := os.Mkdir(link, 0o755); err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = os.Remove(link)
		}
	}()
	p, err := windows.UTF16PtrFromString(link)
	if err != nil {
		return err
	}
	h, err := windows.CreateFile(p, windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING,
		windows.FILE_FLAG_BACKUP_SEMANTICS|windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	var n uint32
	return windows.DeviceIoControl(h, windows.FSCTL_SET_REPARSE_POINT, &buf[0], uint32(len(buf)), nil, 0, &n, nil)
}
