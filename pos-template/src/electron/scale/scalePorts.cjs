/**
 * The scale's plug. The renderer reads it with Web Serial (lib/scaleLink.js), so that no native
 * module has to be compiled; here Electron asks which port it gets. The renderer cannot see the
 * ports' names, so it says beforehand which one it wants, or null to only look.
 */
let wanted = null;
let seen = [];

const nameOf = (port) => port.portName || port.portId;

function watchPorts(session) {
  session.on('select-serial-port', (event, ports, _webContents, callback) => {
    event.preventDefault();
    seen = ports.map((port) => ({ port: nameOf(port), label: port.displayName || nameOf(port) }));
    const found = wanted && ports.find((port) => nameOf(port) === wanted);
    callback(found ? found.portId : '');
  });
}
const want = (port) => { wanted = port ? String(port) : null; };
const seenPorts = () => seen;

module.exports = { watchPorts, want, seenPorts };
