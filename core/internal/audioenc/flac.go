package audioenc

import (
	"bytes"

	"github.com/mewkiz/flac"
	"github.com/mewkiz/flac/frame"
	"github.com/mewkiz/flac/meta"
)

// flacBlock is the samples per channel in one FLAC frame.
const flacBlock = 4096

func encodeFLAC(a Audio) ([]byte, error) {
	var out bytes.Buffer
	frames := a.Frames()
	enc, err := flac.NewEncoder(&out, &meta.StreamInfo{
		BlockSizeMin:  flacBlock,
		BlockSizeMax:  flacBlock,
		SampleRate:    uint32(a.Rate),
		NChannels:     uint8(a.Channels),
		BitsPerSample: 16,
		NSamples:      uint64(frames),
	})
	if err != nil {
		return nil, err
	}
	layout := frame.ChannelsMono
	if a.Channels == 2 {
		layout = frame.ChannelsLR
	}
	for start := 0; start < frames; start += flacBlock {
		n := min(flacBlock, frames-start)
		f := &frame.Frame{Header: frame.Header{
			HasFixedBlockSize: true,
			BlockSize:         uint16(n),
			SampleRate:        uint32(a.Rate),
			Channels:          layout,
			BitsPerSample:     16,
		}}
		for ch := 0; ch < a.Channels; ch++ {
			s := make([]int32, n)
			for i := range s {
				s[i] = int32(a.Samples[(start+i)*a.Channels+ch])
			}
			// The encoder picks the best predictor itself; Verbatim is only the
			// starting point it is given.
			f.Subframes = append(f.Subframes, &frame.Subframe{
				SubHeader: frame.SubHeader{Pred: frame.PredVerbatim},
				Samples:   s,
				NSamples:  n,
			})
		}
		if err := enc.WriteFrame(f); err != nil {
			return nil, err
		}
	}
	if err := enc.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
