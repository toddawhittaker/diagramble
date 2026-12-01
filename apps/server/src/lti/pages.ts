// The pages a refused Canvas launch shows (SPEC.md section 1, "Canvas launch"). One plain
// sentence, the same for every refusal, so the page never says which check failed; the
// server's log names it. A launch inside a frame gets its own sentence. Plain HTML styled
// only by /sign-in.css.

/** What a refused launch tells the person. */
export const REFUSAL_SENTENCE =
  "Diagramble could not sign you in from this course link. Go back to the course and open the link again.";

/** What a launch that arrives inside a frame tells the person. */
export const FRAMED_SENTENCE =
  "Diagramble opens in its own tab. Ask your instructor to set this tool to open in a new tab.";

/** The refusal page's policy: its stylesheet only, and never framed. */
export const REFUSAL_POLICY = "default-src 'none'; style-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";

/**
 * The framed-launch page's policy: its stylesheet only, and the one policy that lets a
 * page be framed, so the platform's frame can show the sentence.
 */
export const FRAMED_POLICY = "default-src 'none'; style-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors *";

/** The whole refusal document. It holds no text from the request, so nothing needs escaping. */
export function renderRefusalPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Could not sign in · Diagramble</title>
  <link rel="stylesheet" href="/sign-in.css">
</head>
<body>
  <main class="sign-in">
    <h1>Could not sign in</h1>
    <p class="sign-in-alert"><span>${REFUSAL_SENTENCE}</span></p>
  </main>
</body>
</html>
`;
}

/** The whole framed-launch document: one sentence, no form and no script. */
export function renderFramedPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Open in a new tab · Diagramble</title>
  <link rel="stylesheet" href="/sign-in.css">
</head>
<body>
  <main class="sign-in">
    <h1>Open in a new tab</h1>
    <p class="sign-in-alert"><span>${FRAMED_SENTENCE}</span></p>
  </main>
</body>
</html>
`;
}
