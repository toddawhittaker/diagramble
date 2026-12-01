// Sign out, for a password account only (docs/SPEC.md section 1, "Sign-in"). A Canvas
// launch has no button: a Canvas student signs in again by launching Diagramble from Canvas
// (docs/SPEC.md section 1, "Canvas launch").
//
// The tab gives up its editing lease before the form goes (docs/SPEC.md section 3.9): once
// the session has ended the server refuses the release, and signing straight back in would
// open read-only until the lease ran out. A release with no answer holds sign-out up for two
// seconds at most; the lease then lapses on its own. While it waits the button says so and
// keeps the focus, but takes no second press.
import { type FormEvent, useState } from "react";
import { Button } from "react-aria-components";
import { courseId, releaseEditing } from "../launch/hooks.ts";

const RELEASE_WAIT_MS = 2000;

export function SignOut() {
  const [leaving, setLeaving] = useState(false);
  if (courseId() !== null) return null;

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (leaving) return;
    setLeaving(true);
    const form = event.currentTarget;
    const waited = new Promise<void>((resolve) => setTimeout(resolve, RELEASE_WAIT_MS));
    void Promise.race([releaseEditing(), waited]).then(() => form.submit());
  }

  return (
    <form className="sign-out" method="post" action="/sign-out" onSubmit={onSubmit}>
      <Button className="btn" type="submit" isPending={leaving}>
        {leaving ? "Signing out…" : "Sign out"}
      </Button>
    </form>
  );
}
