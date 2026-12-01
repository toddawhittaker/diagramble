// Sign out, for a password account only (docs/SPEC.md section 1, "Sign-in"). A Canvas
// launch has no button: inside Canvas's frame it would land on the sign-in page, which is
// never shown in a frame.
import { Button } from "react-aria-components";
import { courseId } from "../launch/hooks.ts";

export function SignOut() {
  if (courseId() !== null) return null;
  return (
    <form className="sign-out" method="post" action="/sign-out">
      <Button className="btn" type="submit">
        Sign out
      </Button>
    </form>
  );
}
