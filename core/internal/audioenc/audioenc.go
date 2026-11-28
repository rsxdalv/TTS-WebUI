// Package audioenc turns PCM audio into files a client can use: wav, raw pcm,
// flac and Opus in Ogg. It is pure Go (CGO_ENABLED=0) and every encoder it uses
// is under a license that does not touch the core's own: see
// core/THIRD_PARTY_NOTICES.md and decision D23.
//
// mp3 and aac are deliberately not linked in: the only Go encoders for them are
// LGPL. They are made by ffmpeg run as a separate process (ffmpeg.go), which is
// reached through the HTTP handler; Encode itself refuses them.
package audioenc

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"strings"
)

// Format is an output format.
type Format string

const (
	WAV  Format = "wav"  // 16-bit PCM in a RIFF/WAVE file
	PCM  Format = "pcm"  // raw 16-bit little-endian samples at 24 kHz (OpenAI's pcm), no header
	FLAC Format = "flac" // lossless
	Opus Format = "opus" // Ogg Opus file
	MP3  Format = "mp3"  // made by ffmpeg (libmp3lame), see ffmpeg.go
	AAC  Format = "aac"  // AAC-LC in ADTS, made by ffmpeg, see ffmpeg.go
)

// External reports whether the format is made by ffmpeg, not by Encode.
func (f Format) External() bool { return f == MP3 || f == AAC }

// ErrNotBuiltIn is returned by Encode for mp3 and aac, which only ffmpeg makes.
var ErrNotBuiltIn = errors.New("audioenc: no built-in encoder for this format")

// ParseFormat reads a format name such as the response_format of the OpenAI
// speech API.
func ParseFormat(s string) (Format, error) {
	switch f := Format(strings.ToLower(strings.TrimSpace(s))); f {
	case WAV, PCM, FLAC, Opus, MP3, AAC:
		return f, nil
	default:
		return "", fmt.Errorf("audioenc: unknown format %q", s)
	}
}

// ContentType is the MIME type to send with the encoded bytes.
func (f Format) ContentType() string {
	switch f {
	case WAV:
		return "audio/wav"
	case PCM:
		return "audio/pcm"
	case FLAC:
		return "audio/flac"
	case Opus:
		return "audio/ogg"
	case MP3:
		return "audio/mpeg"
	case AAC:
		return "audio/aac"
	}
	return "application/octet-stream"
}

// Extension is the file extension, without the dot.
func (f Format) Extension() string { return string(f) }

// Audio is interleaved 16-bit PCM.
type Audio struct {
	Rate     int // samples per second per channel
	Channels int // 1 or 2
	Samples  []int16
}

// Frames is the number of samples per channel.
func (a Audio) Frames() int {
	if a.Channels < 1 {
		return 0
	}
	return len(a.Samples) / a.Channels
}

func (a Audio) validate() error {
	switch {
	case a.Channels < 1 || a.Channels > 2:
		return fmt.Errorf("audioenc: %d channels (1 or 2 are supported)", a.Channels)
	case a.Rate < 1 || a.Rate > 655350:
		return fmt.Errorf("audioenc: sample rate %d", a.Rate)
	case len(a.Samples) == 0:
		return errors.New("audioenc: no audio")
	case len(a.Samples)%a.Channels != 0:
		return errors.New("audioenc: sample count is not a multiple of the channel count")
	}
	return nil
}

// Encode encodes a in format f.
func Encode(f Format, a Audio) ([]byte, error) {
	if f.External() {
		return nil, fmt.Errorf("%w: %s (it is made by ffmpeg, through the handler)", ErrNotBuiltIn, f)
	}
	if err := a.validate(); err != nil {
		return nil, err
	}
	switch f {
	case WAV:
		return encodeWAV(a)
	case PCM:
		// OpenAI's pcm is raw samples at 24 kHz, whatever the engine's rate.
		s := a.Samples
		if a.Rate != 24000 {
			s = resample(s, a.Channels, a.Rate, 24000)
		}
		return rawPCM(s), nil
	case FLAC:
		return encodeFLAC(a)
	case Opus:
		return encodeOpus(a)
	}
	return nil, fmt.Errorf("audioenc: unknown format %q", string(f))
}

func rawPCM(s []int16) []byte {
	out := make([]byte, 2*len(s))
	for i, v := range s {
		binary.LittleEndian.PutUint16(out[2*i:], uint16(v))
	}
	return out
}

func encodeWAV(a Audio) ([]byte, error) {
	data := 2 * len(a.Samples)
	if data > math.MaxUint32-36 {
		return nil, errors.New("audioenc: audio is too long for a WAV file")
	}
	out := make([]byte, 44, 44+data)
	copy(out[0:], "RIFF")
	binary.LittleEndian.PutUint32(out[4:], uint32(36+data))
	copy(out[8:], "WAVEfmt ")
	binary.LittleEndian.PutUint32(out[16:], 16)
	binary.LittleEndian.PutUint16(out[20:], 1) // integer PCM
	binary.LittleEndian.PutUint16(out[22:], uint16(a.Channels))
	binary.LittleEndian.PutUint32(out[24:], uint32(a.Rate))
	binary.LittleEndian.PutUint32(out[28:], uint32(a.Rate*a.Channels*2))
	binary.LittleEndian.PutUint16(out[32:], uint16(a.Channels*2))
	binary.LittleEndian.PutUint16(out[34:], 16)
	copy(out[36:], "data")
	binary.LittleEndian.PutUint32(out[40:], uint32(data))
	return append(out, rawPCM(a.Samples)...), nil
}

// DecodeWAV reads a RIFF/WAVE file (8, 16, 24 or 32-bit integer, or 32-bit
// float samples) into 16-bit Audio. A data chunk whose size is 0 or 0xFFFFFFFF,
// or runs past the end (a streamed WAV), is read to the end of the file.
func DecodeWAV(b []byte) (Audio, error) {
	if len(b) < 12 || string(b[0:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return Audio{}, errors.New("audioenc: not a WAV file")
	}
	var format, bits, channels, rate int
	haveFmt := false
	for p := 12; p+8 <= len(b); {
		id := string(b[p : p+4])
		size := int(binary.LittleEndian.Uint32(b[p+4:]))
		body := p + 8
		switch id {
		case "fmt ":
			if size < 16 || body+16 > len(b) {
				return Audio{}, errors.New("audioenc: WAV fmt chunk is too short")
			}
			format = int(binary.LittleEndian.Uint16(b[body:]))
			channels = int(binary.LittleEndian.Uint16(b[body+2:]))
			rate = int(binary.LittleEndian.Uint32(b[body+4:]))
			bits = int(binary.LittleEndian.Uint16(b[body+14:]))
			if format == 0xFFFE && size >= 26 && body+26 <= len(b) {
				format = int(binary.LittleEndian.Uint16(b[body+24:])) // the sub-format
			}
			haveFmt = true
		case "data":
			if !haveFmt {
				return Audio{}, errors.New("audioenc: WAV data chunk before the fmt chunk")
			}
			end := body + size
			if size == 0 || size == math.MaxUint32 || end > len(b) || end < body {
				end = len(b)
			}
			return samplesFromWAV(b[body:end], format, bits, channels, rate)
		}
		p = body + size + size%2
	}
	return Audio{}, errors.New("audioenc: WAV has no data chunk")
}

func samplesFromWAV(d []byte, format, bits, channels, rate int) (Audio, error) {
	if channels < 1 || rate < 1 {
		return Audio{}, errors.New("audioenc: WAV header has no channels or sample rate")
	}
	var width int
	switch {
	case format == 1 && (bits == 8 || bits == 16 || bits == 24 || bits == 32):
		width = bits / 8
	case format == 3 && bits == 32:
		width = 4
	default:
		return Audio{}, fmt.Errorf("audioenc: WAV sample format %d with %d bits is not supported", format, bits)
	}
	n := len(d) / width / channels * channels
	out := make([]int16, n)
	for i := range out {
		s := d[i*width:]
		switch {
		case format == 3:
			f := float64(math.Float32frombits(binary.LittleEndian.Uint32(s)))
			out[i] = int16(math.Round(math.Max(-1, math.Min(1, f)) * 32767))
		case bits == 8:
			out[i] = int16(int(s[0])-128) << 8
		case bits == 16:
			out[i] = int16(binary.LittleEndian.Uint16(s))
		case bits == 24:
			out[i] = int16(int32(uint32(s[0])<<8|uint32(s[1])<<16|uint32(s[2])<<24) >> 16)
		default:
			out[i] = int16(int32(binary.LittleEndian.Uint32(s)) >> 16)
		}
	}
	return Audio{Rate: rate, Channels: channels, Samples: out}, nil
}
