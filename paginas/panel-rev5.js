'use strict';
if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  const link = document.getElementById('panel-rev5');
  if (link) link.hidden = false;
}
