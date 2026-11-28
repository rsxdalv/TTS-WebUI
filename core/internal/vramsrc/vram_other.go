//go:build !windows && !linux

package vramsrc

import "context"

func processVRAM(context.Context, Runner) (map[int]float64, error) { return nil, errUnsupported }

func parentMap() (map[int]int, error) { return nil, errUnsupported }
