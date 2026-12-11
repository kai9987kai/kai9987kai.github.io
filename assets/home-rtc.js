const button = document.querySelector('#home-rtc-check');
const status = document.querySelector('#home-rtc-status');

// Exchange complete descriptions directly between these peers. Neither
// signaling nor ICE needs a third-party server for a same-device loopback.
async function gather(peer, description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      function onState() {
        if (peer.iceGatheringState === 'complete' || peer.signalingState === 'closed') {
          peer.removeEventListener('icegatheringstatechange', onState);
          peer.removeEventListener('signalingstatechange', onState);
          resolve();
        }
      }
      peer.addEventListener('icegatheringstatechange', onState);
      peer.addEventListener('signalingstatechange', onState);
    });
  }
  const local = peer.localDescription;
  if (!local?.sdp.includes('a=candidate:')) throw new DOMException('No local ICE route', 'NotFoundError');
  return local;
}

async function runLoopback() {
  button.disabled = true;
  status.textContent = 'Opening a local data channel…';
  let sender, receiver, timer;
  function closePeers() {
    sender?.close();
    receiver?.close();
  }
  window.addEventListener('pagehide', closePeers, {once:true});
  try {
    sender = new RTCPeerConnection({iceServers: []});
    receiver = new RTCPeerConnection({iceServers: []});
    const channel = sender.createDataChannel('digital-lab-loopback');
    const echo = new Promise((resolve, reject) => {
      const payload = 'Digital Lab';
      let start;
      receiver.ondatachannel = ({channel: incoming}) => {
        incoming.onmessage = event => incoming.send(event.data);
      };
      channel.onopen = () => {
        start = performance.now();
        channel.send(payload);
      };
      channel.onmessage = event => {
        if (event.data === payload) resolve((performance.now() - start).toFixed(1));
      };
      channel.onerror = () => reject(new Error('Channel failed'));
    });
    async function negotiate() {
      await receiver.setRemoteDescription(await gather(sender, await sender.createOffer()));
      await sender.setRemoteDescription(await gather(receiver, await receiver.createAnswer()));
    }
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Connection timed out')), 10000);
    });
    const [, elapsed] = await Promise.race([Promise.all([negotiate(), echo]), timeout]);
    status.textContent = 'Message received · ' + elapsed + ' ms round trip on this device.';
  } catch (error) {
    status.textContent = error.name === 'NotFoundError'
      ? 'This browser offered no local WebRTC route. Its network or privacy settings may restrict local connections.'
      : 'The local channel could not connect. Run the test again to retry.';
  } finally {
    clearTimeout(timer);
    closePeers();
    window.removeEventListener('pagehide', closePeers);
    button.disabled = false;
  }
}

if (typeof window.RTCPeerConnection === 'function') {
  button.addEventListener('click', runLoopback);
} else {
  button.disabled = true;
  status.textContent = 'WebRTC data channels are unavailable in this browser.';
}
