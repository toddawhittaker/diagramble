import { Radio, RadioGroup } from "react-aria-components";
import { setColourMode, useColourMode } from "../theme/colourMode.ts";

/**
 * Light or dark; the system's mode is checked until the student picks one. A radio group,
 * so Tab lands on the checked mode and the arrow keys change it.
 */
export function ColourSwitch() {
  const mode = useColourMode();
  return (
    <RadioGroup
      className="switch switch-small"
      aria-label="Colour mode"
      orientation="horizontal"
      value={mode}
      onChange={(next) => {
        if (next === "light" || next === "dark") setColourMode(next);
      }}
    >
      <Radio value="light" className="switch-option">Light</Radio>
      <Radio value="dark" className="switch-option">Dark</Radio>
    </RadioGroup>
  );
}
