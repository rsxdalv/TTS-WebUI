//go:build linux

package vramsrc

import (
	"context"
	"errors"
	"os"
	"strconv"
	"strings"
)

func processVRAM(ctx context.Context, smi Runner) (map[int]float64, error) {
	if smi == nil {
		return nil, errors.New("no nvidia-smi")
	}
	out, err := smi(ctx, "--query-compute-apps=pid,used_memory", "--format=csv,noheader,nounits")
	if err != nil {
		return nil, err
	}
	return ParseComputeApps(string(out)), nil
}

// parentMap reads the parent of every process from /proc.
func parentMap() (map[int]int, error) {
	entries, err := os.ReadDir("/proc")
	if err != nil {
		return nil, err
	}
	out := map[int]int{}
	for _, e := range entries {
		pid, err := strconv.Atoi(e.Name())
		if err != nil {
			continue
		}
		b, err := os.ReadFile("/proc/" + e.Name() + "/stat")
		if err != nil {
			continue
		}
		if ppid, ok := parentOfStat(string(b)); ok {
			out[pid] = ppid
		}
	}
	return out, nil
}

// parentOfStat reads ppid from "pid (comm) state ppid ...". comm may hold
// spaces and parentheses, so the fields start after the last ")".
func parentOfStat(stat string) (int, bool) {
	i := strings.LastIndexByte(stat, ')')
	if i < 0 {
		return 0, false
	}
	f := strings.Fields(stat[i+1:])
	if len(f) < 2 {
		return 0, false
	}
	ppid, err := strconv.Atoi(f[1])
	return ppid, err == nil
}
