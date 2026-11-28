package audioenc

import (
	"bytes"
	"fmt"

	"github.com/thesyncim/gopus"
	"github.com/thesyncim/gopus/container/ogg"
)

// opusPreSkip is the decoder's start-up delay in samples at 48 kHz that the Ogg
// header asks players to drop (RFC 7845 recommends at least 80 ms of lookahead
// to be covered; 312 is the value libopus-based encoders write).
const opusPreSkip = 312

// opusBitrate is bits per second per channel.
const opusBitrate = 64000

func nativeOpusRate(r int) bool {
	switch r {
	case 8000, 12000, 16000, 24000, 48000:
		return true
	}
	return false
}

// encodeOpus writes an Ogg Opus file (RFC 7845). Rates Opus does not take
// (44.1 kHz, 22.05 kHz, 32 kHz, ...) are resampled to 48 kHz first.
func encodeOpus(a Audio) ([]byte, error) {
	rate, samples := a.Rate, a.Samples
	if !nativeOpusRate(rate) {
		samples = resample(samples, a.Channels, rate, 48000)
		rate = 48000
	}
	enc, err := gopus.NewEncoder(gopus.EncoderConfig{SampleRate: rate, Channels: a.Channels, Application: gopus.ApplicationAudio})
	if err != nil {
		return nil, fmt.Errorf("audioenc: opus: %w", err)
	}
	if err := enc.SetBitrate(opusBitrate * a.Channels); err != nil {
		return nil, fmt.Errorf("audioenc: opus: %w", err)
	}
	var out bytes.Buffer
	w, err := ogg.NewWriter(&out, uint32(a.Rate), uint8(a.Channels))
	if err != nil {
		return nil, fmt.Errorf("audioenc: opus: %w", err)
	}

	// 20 ms frames. The stream is the input plus enough silence to flush the
	// encoder's lookahead; the last page's granule position trims the padding so
	// that duration = granule - pre-skip is exactly the input's length.
	frame := rate / 50
	in48 := int((int64(len(samples)/a.Channels)*48000 + int64(rate)/2) / int64(rate)) // input length at 48 kHz
	target := in48 + opusPreSkip                                                      // final granule position
	packets := (target + 959) / 960
	pcm := make([]int16, frame*a.Channels)
	buf := make([]byte, 4000)
	for p := 0; p < packets; p++ {
		clear(pcm)
		if lo := p * frame * a.Channels; lo < len(samples) {
			copy(pcm, samples[lo:])
		}
		n, err := enc.EncodeInt16(pcm, buf)
		if err != nil {
			return nil, fmt.Errorf("audioenc: opus: %w", err)
		}
		if p == packets-1 {
			err = w.WriteFinalPacket(buf[:n], target-p*960)
		} else {
			err = w.WritePacket(buf[:n], 960)
		}
		if err != nil {
			return nil, fmt.Errorf("audioenc: opus: %w", err)
		}
	}
	return out.Bytes(), nil
}
