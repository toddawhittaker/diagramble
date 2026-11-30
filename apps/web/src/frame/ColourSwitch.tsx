import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { setColourMode, useColourMode, type ColourMode } from "../theme/colourMode.ts";

/** Light or dark; the system's mode is selected until the student picks one. */
export function ColourSwitch() {
  const mode = useColourMode();
  return (
    <ToggleButtonGroup
      className="switch switch-small"
      aria-label="Colour mode"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[mode]}
      onSelectionChange={(keys) => {
        const [next] = keys;
        if (next === "light" || next === "dark") setColourMode(next satisfies ColourMode);
      }}
    >
      <ToggleButton id="light" className="switch-option">Light</ToggleButton>
      <ToggleButton id="dark" className="switch-option">Dark</ToggleButton>
    </ToggleButtonGroup>
  );
}
