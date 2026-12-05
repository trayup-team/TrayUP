
const GODOT_CONFIG = {"args":[],"canvasResizePolicy":2,"emscriptenPoolSize":8,"ensureCrossOriginIsolationHeaders":false,"executable":"index","experimentalVK":false,"fileSizes":{"index.pck":5504400,"index.wasm":39514754},"focusCanvas":true,"gdextensionLibs":[],"godotPoolSize":4,"serviceWorker":"index.service.worker.js"};
const GODOT_THREADS_ENABLED = false;
const engine = new Engine(GODOT_CONFIG);

// Hardware Device Orientation / Accelerometer / Gyroscope Bridge for Web
(function() {
	var gyroState = {
		tilt: 0.0,
		rawX: 0.0,
		hasOrientation: false,
		hasMotion: false,
		isIframe: (window.self !== window.top),
		permissionGranted: false
	};
	window.hopyGyro = gyroState;

	function updateTilt(deg) {
		if (deg !== null && deg !== undefined && !isNaN(deg)) {
			gyroState.tilt = Math.max(-90.0, Math.min(90.0, deg));
		}
	}

	function handleOrientation(e) {
		if (e.gamma !== null && e.gamma !== undefined) {
			gyroState.hasOrientation = true;
			var angle = (window.screen && window.screen.orientation && window.screen.orientation.angle) || window.orientation || 0;
			var g = e.gamma;
			var b = e.beta;
			if (angle === 90) {
				updateTilt(b);
			} else if (angle === -90 || angle === 270) {
				updateTilt(-b);
			} else if (angle === 180) {
				updateTilt(-g);
			} else {
				updateTilt(g);
			}
		}
	}

	function handleMotion(e) {
		var acc = e.accelerationIncludingGravity || e.acceleration;
		if (acc && acc.x !== null && acc.x !== undefined) {
			gyroState.hasMotion = true;
			gyroState.rawX = acc.x;
			// If deviceorientation is unavailable or flat, derive tilt from accelerometer X
			// In portrait: tilt right is negative on iOS/standard, or positive on some Android
			if (!gyroState.hasOrientation || Math.abs(gyroState.tilt) < 0.2) {
				updateTilt(acc.x * 6.0);
			}
		}
	}

	// 1. Immediately listen on window and document (Android Chrome, Firefox, etc.)
	try {
		window.addEventListener('deviceorientation', handleOrientation, true);
		window.addEventListener('deviceorientationabsolute', handleOrientation, true);
		window.addEventListener('devicemotion', handleMotion, true);
		document.addEventListener('deviceorientation', handleOrientation, true);
		document.addEventListener('devicemotion', handleMotion, true);
	} catch (err) {}

	// 2. Generic Sensor API for modern Chrome Android
	if (typeof RelativeOrientationSensor !== 'undefined') {
		try {
			var sensor = new RelativeOrientationSensor({ frequency: 60 });
			sensor.addEventListener('reading', function() {
				if (sensor.quaternion) {
					var q = sensor.quaternion;
					var sinr_cosp = 2 * (q[3] * q[0] + q[1] * q[2]);
					var cosr_cosp = 1 - 2 * (q[0] * q[0] + q[1] * q[1]);
					var roll = Math.atan2(sinr_cosp, cosr_cosp) * (180.0 / Math.PI);
					gyroState.hasOrientation = true;
					updateTilt(roll);
				}
			});
			sensor.start();
		} catch (err) {}
	} else if (typeof Accelerometer !== 'undefined') {
		try {
			var acl = new Accelerometer({ frequency: 60 });
			acl.addEventListener('reading', function() {
				if (acl.x !== null && (!gyroState.hasOrientation || Math.abs(gyroState.tilt) < 0.2)) {
					gyroState.hasMotion = true;
					updateTilt(acl.x * 6.0);
				}
			});
			acl.start();
		} catch (err) {}
	}

	// 3. User-gesture permission trigger (required by iOS 13+ Safari)
	window.hopyRequestGyroPermission = function() {
		if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
			DeviceOrientationEvent.requestPermission().then(function(state) {
				if (state === 'granted') {
					gyroState.permissionGranted = true;
					window.addEventListener('deviceorientation', handleOrientation, true);
					window.addEventListener('devicemotion', handleMotion, true);
				}
			}).catch(function() {});
		}
		if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
			DeviceMotionEvent.requestPermission().then(function(state) {
				if (state === 'granted') {
					window.addEventListener('devicemotion', handleMotion, true);
				}
			}).catch(function() {});
		}
	};

	window.hopyGetTilt = function() {
		return gyroState.tilt;
	};

	window.hopyIsSensorActive = function() {
		return gyroState.hasOrientation || gyroState.hasMotion;
	};

	window.hopyIsIframe = function() {
		return gyroState.isIframe;
	};

	// Show popout banner on mobile if running in an iframe with blocked sensors
	if (gyroState.isIframe) {
		setTimeout(function() {
			const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
				(navigator.maxTouchPoints && navigator.maxTouchPoints > 1 && window.innerHeight > window.innerWidth);
			if (isMobile && !gyroState.hasOrientation && !gyroState.hasMotion) {
				var banner = document.getElementById('iframe-popout-banner');
				if (banner) banner.style.display = 'block';
			}
		}, 1800);
	}

	// Request mobile vertical fullscreen and trigger sensor permissions on user interaction
	function onUserInteraction() {
		window.hopyRequestGyroPermission();

		const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
			(navigator.maxTouchPoints && navigator.maxTouchPoints > 1 && window.innerHeight > window.innerWidth);
		if (!isMobile) return;
		
		const elem = document.documentElement;
		if (!document.fullscreenElement && !document.webkitFullscreenElement) {
			const req = elem.requestFullscreen || elem.webkitRequestFullscreen || elem.msRequestFullscreen;
			if (req) {
				req.call(elem).then(() => {
					if (screen.orientation && screen.orientation.lock) {
						screen.orientation.lock('portrait').catch(() => {});
					}
				}).catch(() => {});
			}
		} else if (screen.orientation && screen.orientation.lock) {
			screen.orientation.lock('portrait').catch(() => {});
		}
	}

	window.addEventListener('touchstart', onUserInteraction, { passive: true });
	window.addEventListener('pointerdown', onUserInteraction, { passive: true });
	window.addEventListener('click', onUserInteraction, { passive: true });
})();

(function () {
	const statusOverlay = document.getElementById('status');
	const statusProgress = document.getElementById('status-progress');
	const statusNotice = document.getElementById('status-notice');

	let initializing = true;
	let statusMode = '';

	function setStatusMode(mode) {
		if (statusMode === mode || !initializing) {
			return;
		}
		if (mode === 'hidden') {
			statusOverlay.remove();
			initializing = false;
			return;
		}
		statusOverlay.style.visibility = 'visible';
		statusProgress.style.display = mode === 'progress' ? 'block' : 'none';
		statusNotice.style.display = mode === 'notice' ? 'block' : 'none';
		statusMode = mode;
	}

	function setStatusNotice(text) {
		while (statusNotice.lastChild) {
			statusNotice.removeChild(statusNotice.lastChild);
		}
		const lines = text.split('\n');
		lines.forEach((line) => {
			statusNotice.appendChild(document.createTextNode(line));
			statusNotice.appendChild(document.createElement('br'));
		});
	}

	function displayFailureNotice(err) {
		console.error(err);
		if (err instanceof Error) {
			setStatusNotice(err.message);
		} else if (typeof err === 'string') {
			setStatusNotice(err);
		} else {
			setStatusNotice('An unknown error occurred.');
		}
		setStatusMode('notice');
		initializing = false;
	}

	const missing = Engine.getMissingFeatures({
		threads: GODOT_THREADS_ENABLED,
	});

	if (missing.length !== 0) {
		if (GODOT_CONFIG['serviceWorker'] && GODOT_CONFIG['ensureCrossOriginIsolationHeaders'] && 'serviceWorker' in navigator) {
			let serviceWorkerRegistrationPromise;
			try {
				serviceWorkerRegistrationPromise = navigator.serviceWorker.getRegistration();
			} catch (err) {
				serviceWorkerRegistrationPromise = Promise.reject(new Error('Service worker registration failed.'));
			}
			Promise.race([
				serviceWorkerRegistrationPromise.then((registration) => {
					if (registration != null) {
						return Promise.reject(new Error('Service worker already exists.'));
					}
					return registration;
				}).then(() => engine.installServiceWorker()),
				new Promise((resolve) => {
					setTimeout(() => resolve(), 2000);
				}),
			]).then(() => {
				window.location.reload();
			}).catch((err) => {
				console.error('Error while registering service worker:', err);
			});
		} else {
			const missingMsg = 'Error\nThe following features required to run Godot projects on the Web are missing:\n';
			displayFailureNotice(missingMsg + missing.join('\n'));
		}
	} else {
		setStatusMode('progress');
		engine.startGame({
			'onProgress': function (current, total) {
				if (current > 0 && total > 0) {
					statusProgress.value = current;
					statusProgress.max = total;
				} else {
					statusProgress.removeAttribute('value');
					statusProgress.removeAttribute('max');
				}
			},
		}).then(() => {
			setStatusMode('hidden');
		}, displayFailureNotice);
	}
}());
		
// Added by TrayUP: delegated listeners for the shell's two buttons. The inline onclick
// attributes were moved here so the page can run under the site's no-inline-script CSP.
document.addEventListener('click', function (event) {
  var button = event.target && event.target.closest ? event.target.closest('button[data-action]') : null;
  if (!button) return;
  if (button.getAttribute('data-action') === 'launch-tab') {
    window.open(window.location.href, '_blank');
  } else if (button.getAttribute('data-action') === 'dismiss-popout') {
    document.getElementById('iframe-popout-banner').style.display = 'none';
  }
});
