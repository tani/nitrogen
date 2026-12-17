import { useState } from "react";
import { containerNames } from "@nitrogen-browser/shared/chrome";
import { run, type State, type Tab } from "@nitrogen-browser/shared/model";
import {
  dataNames,
  permissionNames,
  type CertificateInfo,
  type DataKind,
  type SitePermission,
} from "@nitrogen-browser/shared/privacy";
import { Switch } from "@nitrogen-browser/shared/Switch";
import { FormActions } from "@nitrogen-browser/shared/ui/FormActions";
import { SettingsRow } from "@nitrogen-browser/shared/ui/SettingsRow";
import { SettingsSection } from "@nitrogen-browser/shared/ui/SettingsSection";
import css from "./Privacy.module.css";

const containers = (Object.keys(containerNames) as Tab["c"][]).filter(
  (c) => window.host.extensions.containers || c === "personal",
);
const kinds = Object.keys(dataNames) as DataKind[];
const permissions = Object.keys(permissionNames) as SitePermission[];

function SavedSites({ state }: { state: State }) {
  const [error, setError] = useState("");
  const rows = containers.flatMap((c) =>
    Object.entries(state.permissions?.[c] ?? {}).map(([origin, allowed]) => (
      <SettingsRow key={`${c}:${origin}`} className={css.site}>
        <div>
          <bdi>{origin}</bdi>
          <small>
            {containerNames[c]} · {allowed.map((name) => permissionNames[name]).join("、")}
          </small>
        </div>
        <button
          className="secondary"
          aria-label={`${containerNames[c]}の ${origin} の許可を取り消す`}
          onClick={() => {
            setError("");
            run("revokeSite", c, origin).catch(() => setError("許可を取り消せませんでした。"));
          }}
        >
          許可を取り消す
        </button>
      </SettingsRow>
    )),
  );
  return (
    <>
      <SettingsSection title="サイトの権限">
        {rows.length ? rows : "許可したサイトはありません。"}
      </SettingsSection>
      <p>
        既定ではすべて拒否します。許可するには、対象のページを開き「サイト情報」を選びます。
        許可を取り消した後は、使用中のページを再読み込みしてください。
        {window.host.extensions.containers && "一時コンテナの許可はアプリの終了時に消えます。"}
      </p>
      {error && <div role="alert">{error}</div>}
    </>
  );
}

function ClearData({ initial }: { initial: Tab["c"] }) {
  const [c, setContainer] = useState(initial);
  const [selection, select] = useState<DataKind[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function clear() {
    const names = selection.map((kind) => dataNames[kind]).join("、");
    if (!confirm(`「${containerNames[c]}」の${names}を削除しますか？\nこの操作は取り消せません。`))
      return;
    setBusy(true);
    setStatus("削除しています…");
    try {
      await run("clearData", c, selection);
      setStatus(`「${containerNames[c]}」の${names}を削除しました。`);
      select([]);
    } catch {
      setStatus("データの削除を完了できませんでした。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection title="閲覧データの削除">
        <SettingsRow as="label">
          コンテナ
          <select
            aria-label="削除するコンテナ"
            disabled={busy}
            value={c}
            onChange={(e) => {
              setContainer(e.target.value as Tab["c"]);
              setStatus("");
            }}
          >
            {containers.map((key) => (
              <option key={key} value={key}>
                {containerNames[key]}
              </option>
            ))}
          </select>
        </SettingsRow>
        {kinds.map((kind) => (
          <SettingsRow as="label" key={kind}>
            {dataNames[kind]}
            <input
              type="checkbox"
              disabled={busy}
              checked={selection.includes(kind)}
              onChange={(e) => {
                setStatus("");
                select(
                  e.target.checked ? [...selection, kind] : selection.filter((k) => k !== kind),
                );
              }}
            />
          </SettingsRow>
        ))}
        <FormActions status={status}>
          <button
            className={`secondary ${css.warning}`}
            disabled={busy || !selection.length}
            onClick={clear}
          >
            選択したデータを削除…
          </button>
        </FormActions>
      </SettingsSection>
      <p>
        このコンテナのすべてのサイトが対象です。ログアウトしたり、オフラインのデータが失われたりすることがあります。閲覧履歴とサイトの権限は削除されません。
      </p>
    </>
  );
}

export function Privacy({ state }: { state: State }) {
  if (!state.permissions) return null;
  return (
    <>
      <SavedSites state={state} />
      <ClearData initial={state.site?.c ?? "personal"} />
    </>
  );
}

function Certificate({ info }: { info: CertificateInfo }) {
  return (
    <details className={css.certificate}>
      <summary>TLS 証明書</summary>
      <dl>
        <dt>発行先</dt>
        <dd>{info.subject || "情報なし"}</dd>
        <dt>発行者</dt>
        <dd>{info.issuer || "情報なし"}</dd>
        <dt>有効期間</dt>
        <dd>
          {new Date(info.validFrom).toLocaleString("ja-JP")} 〜{" "}
          {new Date(info.validTo).toLocaleString("ja-JP")}
        </dd>
        <dt>フィンガープリント</dt>
        <dd>{info.fingerprint}</dd>
        <dt>Chromium の検証結果</dt>
        <dd>{info.result}</dd>
        <dt>確認日時</dt>
        <dd>{new Date(info.observed).toLocaleString("ja-JP")}</dd>
      </dl>
      <small>
        このコンテナで同じホスト名に対して最後に検証された証明書です。現在のページの接続とは異なる場合があります。
      </small>
    </details>
  );
}

export function SiteInfo({ state }: { state: State }) {
  const [error, setError] = useState("");
  if (!state.permissions) return null;
  if (!state.site) return <SavedSites state={state} />;
  const { id, origin, c, canGrant, certificate } = state.site;
  return (
    <>
      <SettingsSection title="接続" className={css.connection}>
        <strong>{origin}</strong>
        <small>{containerNames[c]}コンテナ</small>
        {origin.startsWith("https:") ? (
          <>
            URL の方式：HTTPS
            {certificate ? (
              <Certificate info={certificate} />
            ) : (
              <small>このホストの TLS 証明書情報は取得できていません。</small>
            )}
          </>
        ) : (
          <div className={css.warning}>HTTP · 通信は暗号化されません。</div>
        )}
      </SettingsSection>
      <SettingsSection title="サイトの権限">
        {canGrant
          ? permissions.map((permission) => {
              const checked = state.permissions?.[c]?.[origin]?.includes(permission) ?? false;
              return (
                <SettingsRow key={permission} as="label">
                  {permissionNames[permission]}
                  <Switch
                    label={permissionNames[permission]}
                    checked={checked}
                    onChange={() => {
                      setError("");
                      run(
                        "sitePermission",
                        { id, c, origin },
                        { permission, allow: !checked },
                      ).catch(() =>
                        setError("権限を変更できませんでした。サイトを確認してください。"),
                      );
                    }}
                  />
                </SettingsRow>
              );
            })
          : "HTTPS またはローカルのページを開いているときに権限を変更できます。"}
      </SettingsSection>
      {canGrant && (
        <p>
          オンにした項目だけを、このコンテナの同じサイトで許可します。
          {c === "private" && "一時コンテナの許可はアプリの終了時に消えます。"}
          変更を反映するには、開いているページを再読み込みしてください。
        </p>
      )}
      {error && <div role="alert">{error}</div>}
    </>
  );
}
