import { useState, type FormEvent } from "react";
import { randomAvatar, type Avatar as AvatarData } from "../../../shared/avatar.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import { NAME_MAX, ROOM_CODE_LENGTH } from "../../../shared/protocol.ts";
import { Avatar } from "../avatar/Avatar.tsx";
import { Editor } from "../avatar/Editor.tsx";
import { random } from "../net.ts";
import { Button } from "../ui/common.tsx";

export interface Profile {
  name: string;
  avatar: AvatarData;
}

interface Props {
  initial: Profile;
  /** Null when editing in the lobby: the room is already chosen. */
  code: string | null;
  onSubmit: (profile: Profile, code: string) => Promise<string | null>;
  onCancel?: () => void;
}

export function Join({ initial, code, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial.name);
  const [avatar, setAvatar] = useState(initial.avatar);
  const [room, setRoom] = useState(code ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const editing = code === null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || (!editing && room.length !== ROOM_CODE_LENGTH)) return;
    setBusy(true);
    const problem = await onSubmit({ name: name.trim(), avatar }, room);
    setBusy(false);
    setError(problem);
  }

  if (drawing) {
    return (
      <div className="screen">
        <Editor value={avatar} onChange={setAvatar} />
        <Button className="primary big" onClick={() => setDrawing(false)}>{fi.join.save}</Button>
      </div>
    );
  }

  return (
    <form className="screen join" onSubmit={submit}>
      <h1 className="logo">{fi.appName}</h1>
      {!editing && (
        <label className="field code-field">
          <span>{fi.join.codeLabel}</span>
          <input
            className="code-input"
            value={room}
            onChange={(e) => setRoom(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, ROOM_CODE_LENGTH))}
            placeholder={fi.join.codePlaceholder}
            autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
          />
        </label>
      )}

      <div className="join-avatar">
        <Avatar avatar={avatar} />
        <div className="join-avatar-buttons">
          <Button onClick={() => setAvatar(randomAvatar(random))}>🎲 {fi.join.reroll}</Button>
          <Button onClick={() => setDrawing(true)}>{fi.join.editAvatar}</Button>
        </div>
      </div>

      <label className="field">
        <span>{fi.join.nameLabel}</span>
        <input
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder={fi.join.namePlaceholder}
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
        />
      </label>

      {error && <p className="notice bad" role="alert">{fi.join.errors[error] ?? error}</p>}

      <Button type="submit" className="primary big" disabled={busy || !name.trim()}>
        {editing ? fi.join.save : fi.join.go}
      </Button>
      {onCancel && <Button className="quiet" onClick={onCancel}>{fi.common.back}</Button>}
    </form>
  );
}
