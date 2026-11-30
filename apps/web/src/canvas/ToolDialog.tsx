// The small dialog a tool opens before it changes the model (BRIEFS section 3): a name for
// a new symbol, the data a new flow carries, or the event of a control flow. Confirming
// sends one command; Escape or Cancel sends nothing. A refusal is shown on the field
// itself, with the focus back in it, never only behind the modal (WCAG 3.3.1, 4.1.3).
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Button, ComboBox, Dialog, FieldError, Heading, Input, Label, ListBox, ListBoxItem, Modal, Popover, Text, TextField,
} from "react-aria-components";

type Props = {
  title: string;
  submit: string;
  /** The text the field starts with, such as the name being changed. */
  initial?: string;
  /** Sends the command; returns why it was refused, or nothing when it was done. */
  onConfirm: (text: string) => string | undefined;
  onCancel: () => void;
  /** The field: given the text so far, how to change it, and the refusal to show on it. */
  field: (text: string, setText: (text: string) => void, error: string | undefined) => ReactNode;
};

export function ToolDialog({ title, submit, initial = "", onConfirm, onCancel, field }: Props) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const form = useRef<HTMLFormElement>(null);
  return (
    <Modal className="tool-dialog-overlay" isOpen isDismissable onOpenChange={(open) => !open && onCancel()}>
      <Dialog className="tool-dialog">
        <form
          ref={form}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const refusal = onConfirm(text);
            if (refusal === undefined) return;
            setError(refusal);
            form.current?.querySelector("input")?.focus();
          }}
        >
          <Heading slot="title">{title}</Heading>
          {field(text, setText, error)}
          <div className="tool-dialog-buttons">
            <Button type="submit">{submit}</Button>
            <Button onPress={onCancel}>Cancel</Button>
          </div>
        </form>
      </Dialog>
    </Modal>
  );
}

type FieldProps = { text: string; onChange: (text: string) => void; error: string | undefined };

export function NameField({ label, hint, text, onChange, error }: FieldProps & { label: string; hint?: string }) {
  return (
    <TextField className="tool-dialog-field" value={text} onChange={onChange} isInvalid={error !== undefined} autoFocus>
      <Label>{label}</Label>
      <Input autoComplete="off" onFocus={(e) => e.currentTarget.select()} />
      {hint !== undefined && <Text slot="description">{hint}</Text>}
      <FieldError className="tool-dialog-error">{error}</FieldError>
    </TextField>
  );
}

type Choice = { id: string; name: string };

/** "Carries": a name from the data dictionary, or a new one. */
export function CarriesField({ choices, text, onChange, error }: FieldProps & { choices: Choice[] }) {
  return (
    <ComboBox
      className="tool-dialog-field"
      allowsCustomValue
      menuTrigger="input"
      inputValue={text}
      onInputChange={onChange}
      defaultItems={choices}
      isInvalid={error !== undefined}
    >
      <Label>Carries</Label>
      <div className="tool-dialog-combo">
        <Input autoFocus autoComplete="off" />
        <Button aria-label="Show the data in the dictionary">▾</Button>
      </div>
      <Text slot="description">An existing name from the dictionary, or a new one</Text>
      <FieldError className="tool-dialog-error">{error}</FieldError>
      <Popover className="tool-dialog-popover">
        <ListBox<Choice>>{(item) => <ListBoxItem id={item.id} textValue={item.name}>{item.name}</ListBoxItem>}</ListBox>
      </Popover>
    </ComboBox>
  );
}
