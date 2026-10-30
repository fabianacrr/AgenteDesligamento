import magnumLogo from "./assets/login-reference.png";
import "./portal-header.css";

export function PortalBrand() {
  return (
    <>
      <span className="portal-brand">
        <img src={magnumLogo} alt="Magnum Tires" />
      </span>
      <span className="portal-divider" aria-hidden="true" />
      <span className="portal-title">Portal do RH</span>
    </>
  );
}
