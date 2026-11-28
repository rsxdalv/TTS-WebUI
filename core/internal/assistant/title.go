package assistant

import (
	"encoding/json"
	"strings"
)

// A chat is named by the model, in the same response as its first answer, with a
// tool call: no extra request is made. On the first message of a chat (when the
// user turned this on) the model is offered set_chat_title and told to call it
// once. A response that is only the answer plus that call ends the run there, so
// the title costs nothing but a few tokens in the prompt; a call that comes with
// another tool call rides in a round that was happening anyway. A model that does
// not call it simply leaves the title the page made from the first message.

// TitleToolName is the name of the tool the model calls to name the chat.
const TitleToolName = "set_chat_title"

// TitleInstruction is added to the system prompt of the first turn of a chat.
const TitleInstruction = "This is the first message of a new chat. In the same turn as your answer, call set_chat_title once with a title of at most six words. Do not mention the title or the call in your answer."

const titleMaxChars = 60

var titleToolDef = ToolDef{
	Name:        TitleToolName,
	Description: "Name this chat: a title of at most six words, in the language the user wrote in, that says what the chat is about. Call it once, in the same turn as your answer, and only on the first message of a chat.",
	Schema:      json.RawMessage(`{"type":"object","properties":{"title":{"type":"string","description":"The title: at most six words, no quotes, no ending punctuation."}},"required":["title"]}`),
}

// titleOf reads and cleans the title out of the arguments of a set_chat_title call.
func titleOf(input json.RawMessage) string {
	var in struct {
		Title string `json:"title"`
	}
	if json.Unmarshal(input, &in) != nil {
		return ""
	}
	return CleanTitle(in.Title)
}

// CleanTitle turns what a model wrote into a one-line title of at most 60
// characters: no quotes, markup or ending punctuation, no thinking block.
func CleanTitle(s string) string {
	// A reasoning model may put its thinking first.
	if i := strings.LastIndex(s, "</think>"); i >= 0 {
		s = s[i+len("</think>"):]
	}
	s = strings.TrimSpace(s)
	if i := strings.IndexAny(s, "\r\n"); i >= 0 {
		s = s[:i]
	}
	s = strings.TrimSpace(s)
	if len(s) >= 6 && strings.EqualFold(s[:6], "title:") {
		s = s[6:]
	}
	s = strings.Trim(strings.TrimSpace(s), "\"'`“”‘’*#_ ")
	s = strings.TrimRight(s, ".!?:;,… ")
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > titleMaxChars {
		s = strings.TrimSpace(string(r[:titleMaxChars-1])) + "…"
	}
	return s
}
