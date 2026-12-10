//go:build !windows

package main

// There is no uninstaller window outside Windows: --dialog answers No.
func askYesNo(string, string) bool { return false }

func showMessage(string, string) {}
