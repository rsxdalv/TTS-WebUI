package launcher

import "testing"

func TestEnvValueIsCaseInsensitiveAndTheLastEntryWins(t *testing.T) {
	env := []string{"OPENAI_API_KEY=first", "Path=x", "openai_api_key=second"}
	if got := envValue(env, "OPENAI_API_KEY"); got != "second" {
		t.Errorf("got %q", got)
	}
	if got := envValue(env, "MISSING"); got != "" {
		t.Errorf("a missing variable is empty: %q", got)
	}
}
