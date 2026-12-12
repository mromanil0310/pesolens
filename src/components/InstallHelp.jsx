import { Card } from './ui.jsx'

export default function InstallHelp() {
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone
  return (
    <Card title="Install PesoLens" className="mb">
      {installed ? (
        <p className="small muted" style={{ margin: 0 }}>You’re using the installed app. It works without a connection.</p>
      ) : (
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>iPhone / iPad:</b> in Safari, tap Share, then “Add to Home Screen”.</li>
          <li><b>Android:</b> in Chrome, open the menu, then “Install app”.</li>
          <li><b>Mac:</b> Chrome or Edge, the install icon in the address bar. Safari: File, then “Add to Dock”.</li>
          <li><b>Windows:</b> Chrome or Edge, the install icon in the address bar.</li>
        </ul>
      )}
    </Card>
  )
}
