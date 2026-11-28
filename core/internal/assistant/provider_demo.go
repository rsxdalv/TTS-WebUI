package assistant

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// Demo is a provider that is no model: it mirrors what you write. It needs no key,
// no endpoint and no network, so the chat (the list of chats, streaming, tool
// cards, clips, model-written titles) can be seen and tried without a model.
//
//   - A message is repeated back, quoted, with its mirror image under it.
//   - "/speak some words" calls generate_speech with those words (the real tool, so
//     it needs the speech backend; without it the card shows the error).
//   - "/models" calls list_models.
//   - When the chat's first message offers set_chat_title, it names the chat after
//     the first words of the message (so the option can be seen working).
//
// The answer streams word by word, Delay apart.
type Demo struct {
	// Delay between two words of the answer; 0 is no delay (tests).
	Delay time.Duration
}

// DemoDelay is the pause between words in the app.
const DemoDelay = 30 * time.Millisecond

func (d *Demo) Models(context.Context) ([]string, error) { return []string{"mirror"}, nil }

func (d *Demo) Stream(ctx context.Context, req Request, onText func(string)) (Turn, error) {
	offered := map[string]bool{}
	for _, t := range req.Tools {
		offered[t.Name] = !req.NoTools || t.Name == TitleToolName
	}
	say := func(text string) error {
		if onText == nil {
			return nil
		}
		for _, w := range strings.SplitAfter(text, " ") {
			if d.Delay > 0 {
				select {
				case <-ctx.Done():
					return ctx.Err()
				case <-time.After(d.Delay):
				}
			}
			onText(w)
		}
		return nil
	}

	last := Message{}
	if n := len(req.Messages); n > 0 {
		last = req.Messages[n-1]
	}
	var turn Turn

	// The tools just ran: say what they said.
	var results []Block
	for _, b := range last.Blocks {
		if b.Type == "tool_result" && b.Text != "Title saved." {
			results = append(results, b)
		}
	}
	if len(results) > 0 {
		var sb strings.Builder
		sb.WriteString("Done. This is what the tool said:\n\n")
		for _, r := range results {
			text := strings.TrimSpace(r.Text)
			if len([]rune(text)) > 160 {
				text = string([]rune(text)[:160]) + "…"
			}
			if r.IsError {
				text = "(it failed) " + text
			}
			sb.WriteString("- `" + strings.ReplaceAll(text, "`", "'") + "`\n")
		}
		if err := say(sb.String()); err != nil {
			return Turn{}, err
		}
		turn.Blocks = []Block{{Type: "text", Text: sb.String()}}
		turn.StopReason = "end"
		return turn, nil
	}

	var user strings.Builder
	for _, b := range last.Blocks {
		if b.Type == "text" {
			user.WriteString(b.Text)
		}
	}
	text := strings.TrimSpace(user.String())
	var calls []Block
	var answer string
	switch {
	case offered["generate_speech"] && strings.HasPrefix(text, "/speak ") && strings.TrimSpace(text[7:]) != "":
		input, _ := json.Marshal(map[string]string{"text": strings.TrimSpace(text[7:])})
		answer = "Speaking that with the speech tool.\n\n"
		calls = append(calls, Block{Type: "tool_use", ID: demoID(req), Name: "generate_speech", Input: input})
	case offered["list_models"] && (text == "/models" || strings.EqualFold(text, "list models")):
		answer = "Asking the app which models it has.\n\n"
		calls = append(calls, Block{Type: "tool_use", ID: demoID(req), Name: "list_models", Input: json.RawMessage(`{}`)})
	default:
		answer = fmt.Sprintf("🪞 You said:\n\n> %s\n\nMirrored: `%s`\n\n_This is the demo mirror, not a model. Try `/speak good morning` or `/models`, and watch the list of chats grow._",
			strings.ReplaceAll(text, "\n", "\n> "), reverseRunes(text))
	}
	if offered[TitleToolName] && text != "" {
		input, _ := json.Marshal(map[string]string{"title": demoTitle(text)})
		calls = append(calls, Block{Type: "tool_use", ID: "demo_title", Name: TitleToolName, Input: input})
	}
	if err := say(answer); err != nil {
		return Turn{}, err
	}
	turn.Blocks = []Block{{Type: "text", Text: answer}}
	turn.Blocks = append(turn.Blocks, calls...)
	turn.StopReason = "end"
	if len(calls) > 0 {
		turn.StopReason = "tool_use"
	}
	return turn, nil
}

func demoID(req Request) string { return fmt.Sprintf("demo_call_%d", len(req.Messages)) }

func reverseRunes(s string) string {
	r := []rune(s)
	for i, j := 0, len(r)-1; i < j; i, j = i+1, j-1 {
		r[i], r[j] = r[j], r[i]
	}
	return string(r)
}

// demoTitle is the first words of a message, as a title.
func demoTitle(text string) string {
	words := strings.Fields(strings.TrimPrefix(strings.TrimPrefix(text, "/speak "), "/"))
	if len(words) > 5 {
		words = words[:5]
	}
	t := strings.Join(words, " ")
	if t == "" {
		return "Mirror chat"
	}
	return "Mirror: " + t
}
