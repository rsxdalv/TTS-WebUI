package basicpitch

import (
	"cmp"
	"encoding/binary"
	"math"
	"slices"
)

// The file is laid out as upstream's (pretty_midi): 220 ticks a beat at 120 BPM, a
// tempo track, and one "Electric Piano 1" track with the notes and their pitch bends.
const (
	ticksPerBeat   = 220
	ticksPerSecond = ticksPerBeat * 2 // at 120 BPM
	electricPiano  = 4
)

type event struct {
	tick  int
	order int // within a tick: bends, then note offs and ons by pitch
	data  []byte
}

func tickOf(seconds float64) int { return max(0, int(math.RoundToEven(seconds*ticksPerSecond))) }

// bendValue is a bend in thirds of a semitone as a MIDI pitch wheel value (range of
// two semitones each side), -8192..8191.
func bendValue(thirds int) int {
	return max(-8192, min(8191, int(math.RoundToEven(float64(thirds)*4096/3))))
}

func varLen(b []byte, v int) []byte {
	var tmp [5]byte
	i := len(tmp) - 1
	tmp[i] = byte(v & 0x7f)
	for v >>= 7; v > 0; v >>= 7 {
		i--
		tmp[i] = byte(v&0x7f) | 0x80
	}
	return append(b, tmp[i:]...)
}

func track(b []byte, events []event) []byte {
	var body []byte
	last := 0
	running := byte(0) // a channel message with the status of the one before leaves it out
	for _, e := range events {
		body = varLen(body, e.tick-last)
		last = e.tick
		switch status := e.data[0]; {
		case status >= 0xf0:
			body, running = append(body, e.data...), 0
		case status == running:
			body = append(body, e.data[1:]...)
		default:
			body, running = append(body, e.data...), status
		}
	}
	body = append(body, 1, 0xff, 0x2f, 0) // end of track, one tick later
	b = append(b, "MTrk"...)
	return append(binary.BigEndian.AppendUint32(b, uint32(len(body))), body...)
}

// MIDI writes the notes as a Standard MIDI File (format 1).
func MIDI(notes []Note) []byte {
	b := []byte("MThd")
	b = binary.BigEndian.AppendUint32(b, 6)
	b = binary.BigEndian.AppendUint16(b, 1)
	b = binary.BigEndian.AppendUint16(b, 2)
	b = binary.BigEndian.AppendUint16(b, ticksPerBeat)
	b = track(b, []event{
		{data: []byte{0xff, 0x51, 3, 0x07, 0xa1, 0x20}}, // 500000 us a beat
		{data: []byte{0xff, 0x58, 4, 4, 2, 24, 8}},      // 4/4
	})
	events := []event{{order: -1 << 30, data: []byte{0xc0, electricPiano}}}
	for _, n := range notes {
		events = append(events,
			event{tickOf(n.Start), 1<<20 + n.Pitch<<8 + n.Velocity, []byte{0x90, byte(n.Pitch), byte(n.Velocity)}},
			event{tickOf(n.End), 1<<20 + n.Pitch<<8, []byte{0x90, byte(n.Pitch), 0}})
		for i, bend := range n.Bends {
			at := n.Start
			if len(n.Bends) > 1 {
				at += (n.End - n.Start) * float64(i) / float64(len(n.Bends)-1)
			}
			v := bendValue(bend)
			u := v + 8192
			events = append(events, event{tickOf(at), v, []byte{0xe0, byte(u & 0x7f), byte(u >> 7)}})
		}
	}
	slices.SortStableFunc(events, func(a, b event) int { return cmp.Or(cmp.Compare(a.tick, b.tick), cmp.Compare(a.order, b.order)) })
	return track(b, events)
}
