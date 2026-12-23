package share

import "context"

type visitorKey struct{}

// MarkVisitor marks a request context as coming through a share link.
func MarkVisitor(ctx context.Context) context.Context {
	return context.WithValue(ctx, visitorKey{}, true)
}

// IsVisitor reports whether the request came through a share link. Such a
// request is never "this computer", although the qURL connector that delivers it
// runs here.
func IsVisitor(ctx context.Context) bool {
	v, _ := ctx.Value(visitorKey{}).(bool)
	return v
}
