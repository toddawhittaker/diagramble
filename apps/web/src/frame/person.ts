// Who is signed in, for the account button at the end of the top bar. The server answers
// `GET /api/me` with the display name from Canvas ("" for a password account) and the login.
import { useEffect, useState } from "react";

export type Person = { name: string; login: string };

const FIRST_LETTER = /\p{L}/u;

function firstLetter(word: string): string {
  return FIRST_LETTER.exec(word)?.[0] ?? "";
}

function initialsOf(words: string[]): string {
  const letters = words.map(firstLetter).filter((letter) => letter !== "");
  if (letters.length === 0) return "";
  const first = letters[0] ?? "";
  const last = letters.length > 1 ? (letters.at(-1) ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * The first letters of the first and last words of the name, or of the login split at
 * anything that is not a letter when there is no name; "" when neither gives a letter.
 */
export function initials(person: Person): string {
  return initialsOf(person.name.trim().split(/\s+/u)) || initialsOf(person.login.split(/[^\p{L}]+/u));
}

/** The name to show and to put in the button's accessible name: the display name, else the login. */
export function displayName(person: Person): string {
  return person.name.trim() || person.login.trim();
}

/** The signed-in person, or null when the server does not say: a failure never stops the app. */
export async function fetchPerson(fetchFn: typeof fetch = fetch): Promise<Person | null> {
  try {
    const response = await fetchFn("/api/me", { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null) return null;
    const { name, login } = body as Record<string, unknown>;
    return typeof name === "string" && typeof login === "string" ? { name, login } : null;
  } catch {
    return null;
  }
}

/** The signed-in person once the server answers; null until then, or if it never does. */
export function usePerson(): Person | null {
  const [person, setPerson] = useState<Person | null>(null);
  useEffect(() => {
    let current = true;
    void fetchPerson().then((found) => {
      if (current) setPerson(found);
    });
    return () => {
      current = false;
    };
  }, []);
  return person;
}
