package launcher

// appRunning reports whether any app process is running.
func (l *Launcher) appRunning() bool {
	return l.sup.Running()
}
