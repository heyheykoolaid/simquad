// From Open Pro Whooper src/input.js (tools/extract-input.js): which pad is a radio, which a gamepad
// ---- device identification
const USB_VENDORS = {
  '1209': 'pid.codes (EdgeTX / OpenTX)',
  '0483': 'STMicro (OpenTX / FrSky / Jumper)',
  '1781': 'FrSky',
  '2b90': 'RadioMaster',
  '045e': 'Microsoft (Xbox)',
  '054c': 'Sony (PlayStation)',
  '057e': 'Nintendo',
  '28de': 'Valve (Steam)',
  '046d': 'Logitech',
  '2dc8': '8BitDo',
  '0f0d': 'Hori'
};
const USB_PRODUCTS = { '1209:4f54': 'EdgeTX / OpenTX USB joystick', '0483:5710': 'OpenTX USB joystick' };
const RADIO_HINT =
  /edgetx|opentx|radio|joystick|taranis|frsky|jumper|radiomaster|boxer|zorro|pocket|tx1[26]|tx15|t-?lite|t-?pro|t20|t14|t8sg|betafpv|literadio|helloradiosky|v1[0-9]\b|flysky|elrs|crossfire|tango|mambo|x9d|x9 lite|x-lite|qx7|commando|spektrum|dx\d/i;
const PAD_HINT = /xbox|xinput|dualshock|dualsense|wireless controller|playstation|switch pro|joy-con|8bitdo|gamepad|controller|steam/i;
function describePad(p) {
  if (!p) return null;
  let name = p.id,
    vendor = null,
    product = null;
  let m = p.id.match(/^(.*?)\s*\(\s*(?:STANDARD GAMEPAD\s*)?Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})\s*\)\s*$/i); // Chrome/Edge
  if (m) {
    name = m[1];
    vendor = m[2].toLowerCase();
    product = m[3].toLowerCase();
  } else if ((m = p.id.match(/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i))) {
    vendor = m[1].padStart(4, '0').toLowerCase();
    product = m[2].padStart(4, '0').toLowerCase();
    name = m[3];
  } // Firefox
  name =
    name
      .replace(/\b(USB\s*)?Joystick\b/i, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || p.id;
  const key = vendor && product ? `${vendor}:${product}` : null;
  const isRadio =
    (key && USB_PRODUCTS[key]) ||
    vendor === '1209' ||
    vendor === '0483' ||
    vendor === '1781' ||
    vendor === '2b90' ||
    (RADIO_HINT.test(p.id) && !PAD_HINT.test(p.id) && p.mapping !== 'standard');
  const kind = isRadio ? 'radio' : p.mapping === 'standard' || PAD_HINT.test(p.id) ? 'gamepad' : 'radio';
  return {
    name,
    vendor,
    product,
    firmware: key ? USB_PRODUCTS[key] || USB_VENDORS[vendor] || 'unknown vendor' : null,
    kind,
    axes: p.axes.length,
    buttons: p.buttons.length,
    id: p.id,
    index: p.index
  };
}
