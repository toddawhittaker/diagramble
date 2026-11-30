// The small dialog a tool opens before it changes the model (BRIEFS section 3): a name for
// a new symbol, the data a new flow carries, or the event of a control flow. Confirming
// sends one command; Escape or Cancel sends nothing.
import { useState, type FormEvent, type ReactNode } from "react";
import {
  Button, ComboBox, Dialog, Heading, Input, Label, ListBox, ListBoxItem, Modal, Popover, Text, TextField,
} from "react-aria-components";

type Props = {
  title: string;
  submit: string;
  onConfirm: (text: string) => void;
  onCancel: () => void;
  /** The field: given the text so far and how to change it. */
  field: (text: string, setText: (text: string) => void) => ReactNode;
};

export function ToolDialog({ title, submit, onConfirm, onCancel, field }: Props) {
  const [text, setText] = useState("");
  return (
    <Modal className="tool-dialog-overlay" isOpen isDismissable onOpenChange={(open) => !open && onCancel()}>
      <Dialog className="tool-dialog">
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onConfirm(text);
          }}
        >
          <Heading slot="title">{title}</Heading>
          {field(text, setText)}
          <div className="tool-dialog-buttons">
            <Button type="submit">{submit}</Button>
            <Button onPress={onCancel}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </Modal>
  );
}

export function NameField({ label, hint, text, onChange }: { label: string; hint?: string; text: string; onChange: (text: string) => void }) {
  return (
    <TextField className="tool-dialog-field" value={text} onChange={onChange} autoFocus>
      <Label>{label}</Label>
      <Input autoComplete="off" />
      {hint !== undefined && <Text slot="description">{hint}</Text>}
    </TextField>
  );
}

type Choice = { id: string; name: string };

/** "Carries": a name from the data dictionary, or a new one. */
export function CarriesField({ choices, text, onChange }: { choices: Choice[]; text: string; onChange: (text: string) => void }) {
  return (
    <ComboBox
      className="tool-dialog-field"
      allowsCustomValue
      menuTrigger="input"
      inputValue={text}
      onInputChange={onChange}
      defaultItems={choices}
    >
      <Label>Carries</Label>
      <div className="tool-dialog-combo">
        <Input autoFocus autoComplete="off" />
        <Button aria-label="Show the data in the dictionary">▾</Button>
      </div>
      <Text slot="description">An existing name from the dictionary, or a new one</Text>
      <Popover className="tool-dialog-popover">
        <ListBox<Choice>>{(item) => <ListBoxItem id={item.id} textValue={item.name}>{item.name}</ListBoxItem>}</ListBox>
      </Popover>
    </ComboBox>
  );
}
