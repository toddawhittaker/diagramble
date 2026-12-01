// The account button at the end of the top bar: the signed-in person's initials in a
// circle, opening a menu that names them and holds the colour mode (docs/mockups/STYLES.md,
// "Chosen"). The person loads after the app has opened, so the button shows a plain figure
// until then, or for good if the server never says.
import { useState } from "react";
import type { Selection } from "react-aria-components";
import { Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover } from "react-aria-components";
import { setColourMode, useColourMode } from "../theme/colourMode.ts";
import { displayName, initials, type Person, usePerson } from "./person.ts";

export function Account() {
  const person = usePerson();
  const shown = person === null ? "" : displayName(person);
  const letters = person === null ? "" : initials(person);
  const label = shown === "" ? "Account" : `Account: ${shown}`;
  const [isOpen, setOpen] = useState(false);
  return (
    <MenuTrigger isOpen={isOpen} onOpenChange={setOpen}>
      <Button className="account-button" aria-label={label}>
        {letters === "" ? <PersonFigure /> : <span aria-hidden="true">{letters}</span>}
      </Button>
      <Popover className="menu-popover account-popover" placement="bottom end" offset={4}>
        {/* Tab leaves a menu, as it leaves the browser's own and the canvas's: the menu
            closes and the focus goes back to the button. */}
        <div
          onKeyDownCapture={(event) => {
            if (event.key !== "Tab") return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
          }}
        >
          {person !== null && shown !== "" && <PersonHeading person={person} />}
          <AccountMenu label={label} />
        </div>
      </Popover>
    </MenuTrigger>
  );
}

// Outside the menu, so it is text to read rather than an item to land on; the button's
// accessible name already says who it is.
function PersonHeading({ person }: { person: Person }) {
  const name = person.name.trim();
  const login = person.login.trim();
  return (
    <div className="account-person">
      <p className="account-name">{name || login}</p>
      {name !== "" && login !== "" && <p className="account-login">{login}</p>}
    </div>
  );
}

function AccountMenu({ label }: { label: string }) {
  const mode = useColourMode();
  function choose(keys: Selection): void {
    if (keys === "all") return;
    const [next] = keys;
    if (next === "light" || next === "dark") setColourMode(next);
  }
  return (
    <Menu className="menu" aria-label={label}>
      <MenuSection selectionMode="single" selectedKeys={[mode]} onSelectionChange={choose} disallowEmptySelection>
        <Header className="menu-header">Colour mode</Header>
        <MenuItem id="light" className="menu-item menu-item-check" textValue="Light">
          Light
        </MenuItem>
        <MenuItem id="dark" className="menu-item menu-item-check" textValue="Dark">
          Dark
        </MenuItem>
      </MenuSection>
    </Menu>
  );
}

/** A head and shoulders, for when the person is not known. */
function PersonFigure() {
  return (
    <svg className="account-figure" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="5.5" r="2.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.75 14c.6-2.9 2.6-4.5 5.25-4.5s4.65 1.6 5.25 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
