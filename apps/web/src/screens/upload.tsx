// A file from this device into one Inbox folder: what was chosen, how far it is, why it stopped and that it arrived
// (UX 21.1, Upload and its reasons; BOX-02).
import { useRef, useState, useSyncExternalStore } from "react";
import { formatMoney } from "../format.ts";
import { Icon } from "../icons.tsx";
import { Link, useApp } from "../parts.tsx";
import { filePath } from "../route.ts";
import { Button, Refusal, Said } from "../sheet.tsx";
import type { TextKey } from "../text.ts";
import type { InboxFolder } from "../types.ts";
import { ACCEPTED, type Upload } from "../upload.ts";

const OFF: Record<Exclude<InboxFolder["upload"], "available">, TextKey> = {
  ...{ provider: "box_off_provider", not_proven: "box_off_not_proven", stopped: "box_off_stopped" },
  ...{ paused: "box_off_paused", no_health_right: "box_off_health" },
};
const size = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, "KB"] : [bytes / (1024 * 1024), "MB"];
  return `${formatMoney(value < 10 ? value.toFixed(1).replace(/\.0$/, "") : value.toFixed(0))} ${unit}`;
};

/** `name`: the folder in the words of its button. */
export function Sending({ folder, name }: { folder: InboxFolder; name: string }) {
  const { uploads, state, text } = useApp();
  const { t } = text;
  const upload = useSyncExternalStore(uploads.subscribe, uploads.get);
  const [file, setFile] = useState<File | null>(null);
  /** The name of the folder to which the file on its way goes: another one may be chosen meanwhile. */
  const [to, setTo] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const isGoing = upload !== null && !["arrived", "refused"].includes(upload.phase);
  const why = folder.upload === "available" ? null : OFF[folder.upload];
  const off = file === null || why !== null || isGoing || !state.online;
  return (
    <>
      <input
        ref={picker}
        type="file"
        hidden
        accept={ACCEPTED}
        onChange={({ target }) => {
          const [chosen] = target.files ?? [];
          if (chosen) setFile(chosen);
          target.value = ""; // the same file can be chosen again
        }}
      />
      {file && <p>{t("box_chosen", { name: file.name, size: size(file.size) })}</p>}
      <div className="actions">
        <Button words={t(file ? "box_choose_other" : "box_choose")} press={() => picker.current?.click()} />
        <button
          type="button"
          className="button primary"
          aria-disabled={off || undefined}
          onClick={() => {
            if (off || !file) return;
            setTo(name);
            setFile(null);
            uploads.start(folder.folder_binding_id, file);
          }}
        >
          {t("box_upload")}
        </button>
      </div>
      {why && (
        <p className="line tone-unavailable">
          <Icon name="slash" size={16} />
          <span>
            {t(why)} {folder.stopped_by && t(`src_by_${folder.stopped_by}`)}
          </span>
        </p>
      )}
      {upload && <Progress upload={upload} to={to} />}
    </>
  );
}

function Progress({ upload, to }: { upload: Upload; to: string }) {
  const { uploads, text } = useApp();
  const { t } = text;
  const { file, phase, sent, refused, receipt } = upload;
  const { name } = file;
  if (phase === "arrived")
    return (
      <Said>
        {t(to ? "box_arrived_in" : "box_arrived", { name, to })}{" "}
        {receipt?.intake_id && (
          <Link className="more" to={filePath(receipt.intake_id)}>
            {t("box_open_file")}
          </Link>
        )}
      </Said>
    );
  if (phase === "refused" && refused)
    return (
      <Refusal refused={refused}>
        <b>{name}</b>
      </Refusal>
    );
  const percent = Math.floor((100 * sent) / file.size);
  return (
    <div className="upload">
      <p>
        {t(phase === "stopped" ? "box_interrupted" : phase === "checking" ? "box_checking" : "box_sending", { name })}
      </p>
      <progress value={sent} max={file.size} aria-label={t("box_progress", { name })} />
      <p role="status">{t("box_sent", { sent: size(sent), size: size(file.size), percent })}</p>
      <div className="actions">
        {phase === "stopped" && <Button words={t("box_continue")} press={uploads.resume} />}
        {phase !== "checking" && <Button words={t("box_give_up")} press={uploads.forget} />}
      </div>
    </div>
  );
}
