// The app's own notices. Importing a module here registers its notice
// (registerNotice, registry.ts); NoticeHost imports this file once.
// The setup splash goes first: it hands its pending answer to holdNotices before
// the changelog asks noticesSettled().
import "./setup/setupNotice";
import "./changelog/changelogNotice";
