import { startDemoOver } from "../data/demoStore";
import { t } from "../i18n";
import { Icon } from "./icons";

/** On every screen of the demo, so made-up figures are never taken for someone's own. */
export function DemoBar() {
  return (
    <div className="demo-bar" role="region" aria-label={t("Sample data")}>
      <Icon name="info" size={18} />
      <span className="grow"><strong>{t("Sample data.")}</strong> {t("The money here is made up and kept apart from yours. Try anything.")}</span>
      <span className="row gap8 wrap">
        <button className="btn small-btn" onClick={() => void startDemoOver()}>{t("Start over")}</button>
        <a className="btn primary small-btn" href="/app">{t("Use my own money")}</a>
      </span>
    </div>
  );
}
