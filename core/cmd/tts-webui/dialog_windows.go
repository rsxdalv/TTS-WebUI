//go:build windows

package main

import "golang.org/x/sys/windows"

const idYes = 6

func messageBox(title, text string, flags uint32) int32 {
	t, err := windows.UTF16PtrFromString(text)
	if err != nil {
		return 0
	}
	c, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return 0
	}
	r, _ := windows.MessageBox(0, t, c, flags|windows.MB_SETFOREGROUND|windows.MB_TOPMOST)
	return r
}

// askYesNo shows a window with Yes and No; No is the default.
func askYesNo(title, text string) bool {
	return messageBox(title, text, windows.MB_YESNO|windows.MB_ICONQUESTION|windows.MB_DEFBUTTON2) == idYes
}

func showMessage(title, text string) {
	messageBox(title, text, windows.MB_OK|windows.MB_ICONWARNING)
}
