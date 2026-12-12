/* Client-side script for TrayUP shared (order-wait-orb). */
(function () {
  const STORAGE_KEY = "trayup-active-wait-order";
  const COUNTDOWN_SECONDS = 150;
  const FACT_INTERVAL_MS = 10000;
  const MAX_AGE_MS = 2 * 60 * 60 * 1000;

  const STATUS_MESSAGES = [
    "Kitchen just got your order...",
    "Checking if everything is hot and ready...",
    "Matching your UPI payment at the counter...",
    "Almost there - locking in your token..."
  ];

  const FACTS = [
    "Drinking a glass of water before a meal can improve digestion and help prevent overeating.",
    "Honey never spoils; sealed jars from ancient Egypt over 3,000 years old are still edible.",
    "Chewing food slowly gives your brain 15-20 minutes to register fullness accurately.",
    "Vitamin C from lemon juice helps your body absorb up to 3x more iron from plant foods.",
    "Bananas are naturally slightly radioactive because they are rich in potassium-40.",
    "A 20-minute power nap boosts alertness and memory without causing deep-sleep grogginess.",
    "Your brain uses roughly 20% of your body's total daily energy despite being 2% of its weight.",
    "Turmeric's active compound curcumin absorbs far better when paired with a pinch of black pepper.",
    "Looking 20 feet away for 20 seconds every 20 minutes dramatically reduces screen eye strain.",
    "Cold water takes slightly more calories for your body to warm up, though only ~8 kcal per glass.",
    "Capsaicin in chillies triggers heat receptors, not taste buds, which is why spicy food feels hot.",
    "Milk cools spicy food better than water because casein protein binds to oil-based capsaicin.",
    "Tomatoes, cucumbers, and avocados are all botanically fruits, not vegetables.",
    "Peanuts are legumes related to beans and lentils rather than true tree nuts.",
    "Dark chocolate with 70%+ cocoa contains antioxidants called flavanols that support blood flow.",
    "Listening to instrumental music while studying improves focus compared to songs with lyrics.",
    "Writing notes by hand engages more memory pathways than typing them verbatim.",
    "Walking for just 10 minutes after eating helps flatten post-meal blood sugar spikes.",
    "Garlic releases its healthiest compound, allicin, only after you crush or chop it and wait 10 minutes.",
    "Apples float in water because about 25% of their volume is air.",
    "Coffee peaks in your bloodstream roughly 30 to 45 minutes after you drink it.",
    "Caffeine has a half-life of about 5 hours, so a 4 PM coffee is still half-active at 9 PM.",
    "Green tea contains L-theanine, an amino acid that smooths out caffeine jitters.",
    "Your stomach lining renews itself every 3 to 4 days so stomach acid doesn't digest it.",
    "Smell accounts for roughly 80% of what we perceive as flavor when eating.",
    "Hot food tastes stronger than cold food because warmth releases more aroma molecules.",
    "Ice cream tastes sweeter as it melts because taste receptors respond better near body temperature.",
    "Ginger contains gingerol, clinically shown to calm nausea and settle upset stomachs.",
    "Oats contain beta-glucan, a soluble fiber that helps keep energy steady for hours.",
    "Eggs are one of the few natural food sources of Vitamin D.",
    "Carrots were originally mostly purple and yellow before Dutch growers popularized orange ones.",
    "Strawberries have their seeds on the outside - around 200 tiny seeds per berry.",
    "Pineapples contain bromelain, an enzyme that tenderizes protein and tingles your tongue.",
    "Almonds belong to the same botanical family as peaches and cherries.",
    "Popcorn pops because a tiny droplet of water inside the kernel turns to pressurized steam.",
    "Sourdough bread is easier to digest for many people because fermentation breaks down phytic acid.",
    "Fermented foods like curd, idli, and dosa naturally supply beneficial gut probiotics.",
    "Sprouting moong or chickpeas increases their Vitamin C and makes their protein easier to absorb.",
    "Soaking rice for 20 minutes before cooking helps grains cook evenly and stay fluffy.",
    "Adding a pinch of salt to bitter coffee neutralizes bitterness better than extra sugar.",
    "Fresh eggs sink and lie flat in water; older eggs tilt or float as their air pocket grows.",
    "Storing onions and potatoes together makes both spoil faster due to moisture and ethylene gas.",
    "Bananas ripen faster in a paper bag because it traps natural ethylene gas.",
    "Microwaving vegetables with minimal water preserves more vitamins than boiling them.",
    "Freezing fruits and vegetables locks in nutrients near peak ripeness.",
    "A single teaspoon of soil contains more microorganisms than there are people on Earth.",
    "Octopuses have three hearts, nine brains, and blue copper-based blood.",
    "Honeybees must visit roughly 2 million flowers to make one pound of honey.",
    "Sharks have existed on Earth longer than trees - over 400 million years.",
    "Venus rotates so slowly that one day on Venus is longer than its entire year.",
    "Light from the Sun takes about 8 minutes and 20 seconds to reach Earth.",
    "Sound travels over 4 times faster in water than in air.",
    "Hot water can freeze faster than cold water under certain conditions - the Mpemba effect.",
    "Glass is an amorphous solid, not a slow-flowing liquid as the old myth claims.",
    "Diamonds and pencil graphite are both made of pure carbon arranged differently.",
    "Lightning bolts can heat the surrounding air to 30,000 Kelvin - five times hotter than the Sun's surface.",
    "You cannot hum while holding your nose completely shut because air must escape to vibrate vocal cords.",
    "Human fingerprints are unique even in identical twins because they form from womb pressure.",
    "Your heart beats around 100,000 times every single day.",
    "Red blood cells make a full trip through your body in under 60 seconds.",
    "Your eyes can distinguish roughly 10 million different shades of color.",
    "The strongest muscle by force relative to size in the human body is the jaw's masseter.",
    "Bones are ounce-for-ounce stronger than steel yet flexible enough to absorb shock.",
    "Standing up and stretching for 2 minutes every hour noticeably improves afternoon energy.",
    "Deep exhales longer than your inhales activate the vagus nerve and lower heart rate quickly.",
    "Smiling - even deliberately - can trigger mild feedback signals that ease stress.",
    "Teaching a concept aloud to someone else (the Feynman technique) exposes gaps in understanding fast.",
    "Spaced repetition beats cramming because your brain strengthens memories each time it retrieves them.",
    "Studying right before sleep helps your brain consolidate new facts overnight.",
    "Switching tasks costs up to 23 minutes of refocus time - batching similar tasks saves hours.",
    "Keeping your phone in another room while studying boosts test scores even when it's turned off.",
    "The Pomodoro rhythm (25 min focus + 5 min break) works because short deadlines beat procrastination.",
    "Cold exposure on your face triggers the mammalian dive reflex, slowing your pulse within seconds.",
    "Morning sunlight within 30 minutes of waking anchors your circadian clock for better sleep at night.",
    "Blue light late at night delays melatonin release by up to 90 minutes.",
    "Dehydration of just 2% can measurably reduce attention, reaction time, and mood.",
    "Eating protein at breakfast keeps focus sharper than a sugar-heavy meal.",
    "Nuts like walnuts and almonds provide omega-3s and magnesium that support brain health.",
    "Cardamom, clove, and cinnamon were once traded at prices rivaling gold.",
    "India produces over 70% of the world's spices.",
    "Saffron is the world's most expensive spice by weight because each flower yields only 3 red threads.",
    "Black, green, white, and oolong tea all come from the exact same plant: Camellia sinensis.",
    "Masala chai's spices - ginger, cardamom, clove, cinnamon - each have natural anti-inflammatory compounds.",
    "Basmati rice grains nearly double in length when cooked, unlike short-grain rice that widens.",
    "Paneer is an unaged, acid-set cheese that doesn't melt because its proteins coagulate tightly.",
    "Chickpeas (chana) pack around 15 grams of protein per cooked cup.",
    "Coconut water is naturally rich in potassium and electrolytes, making it great for rehydration.",
    "Mint leaves contain menthol, which tricks cold receptors in your mouth into feeling refreshed.",
    "Fennel seeds (saunf) chewed after meals relax digestive muscles and freshen breath naturally.",
    "Cumin (jeera) stimulates digestive enzymes and has been used in kitchens for over 4,000 years.",
    "Lemon zest contains 5 to 10 times more vitamins and aromatic oils than the juice itself.",
    "Avocados have more potassium per gram than bananas.",
    "Spinach shrinks dramatically when cooked because it is over 90% water.",
    "Roasting vegetables triggers the Maillard reaction, creating hundreds of savory flavor compounds.",
    "Caramelization happens when sugars break down above 160 C, turning golden and nutty.",
    "A dull kitchen knife is more dangerous than a sharp one because it slips instead of gripping.",
    "Wood cutting boards naturally trap and dry out bacteria faster than scarred plastic boards.",
    "Resting cooked food for 5 minutes lets internal juices redistribute evenly.",
    "Adding a splash of acid (lemon or vinegar) at the end brightens flat-tasting dishes instantly.",
    "The first computer bug was a real moth found inside a Harvard Mark II relay in 1947.",
    "The '@' symbol was chosen for email in 1971 by Ray Tomlinson because it wasn't in anyone's name.",
    "The first website ever published (info.cern.ch) went live in August 1991 and is still online.",
    "Wi-Fi doesn't officially stand for Wireless Fidelity - it was a catchy brand name riffing on Hi-Fi.",
    "QR codes were invented in 1994 by Denso Wave in Japan to track car parts on assembly lines.",
    "A QR code can still scan even if up to 30% of it is damaged thanks to Reed-Solomon error correction.",
    "UPI in India processes billions of real-time transactions every month - more than any other instant rail.",
    "Ctrl+Shift+T (or Cmd+Shift+T) instantly reopens your most recently closed browser tab.",
    "Pressing Spacebar scrolls a webpage down cleanly; Shift+Spacebar scrolls back up.",
    "In most code editors, Alt+Up/Down moves an entire line of code without cut-and-paste.",
    "SSD drives have no moving parts, which is why laptops boot in seconds instead of minutes.",
    "Keeping a lithium battery mostly between 20% and 80% extends its long-term cycle lifespan.",
    "Airplane mode charges your phone slightly faster because cellular radios stop searching for towers.",
    "Dark mode saves noticeable battery on OLED screens because black pixels are literally switched off.",
    "GPS satellites must adjust their clocks for Einstein's relativity or locations would drift 10 km/day.",
    "Bluetooth is named after 10th-century Danish king Harald Bluetooth, who united tribes.",
    "The Voyager 1 spacecraft is over 24 billion km away and still communicates with Earth.",
    "There are more possible games of chess than atoms in the observable universe.",
    "A jiffy is an actual unit of time in physics - roughly 1/100th of a second in computing.",
    "Zero was formalized as a mathematical number with arithmetic rules by Brahmagupta in 628 CE.",
    "Pi has been calculated to over 100 trillion digits, yet 39 digits suffice to measure the universe to an atom's width.",
    "Every odd number in English contains the letter 'e'.",
    "The word 'algorithm' comes from the 9th-century Persian mathematician Al-Khwarizmi.",
    "A group of flamingos is called a flamboyance.",
    "Crows can recognize individual human faces and remember them for years.",
    "Dolphins call each other by unique signature whistles - essentially personal names.",
    "Elephants are the only mammals that cannot jump, yet they can walk almost silently.",
    "Cats spend around 70% of their lives sleeping and cannot taste sweetness.",
    "A cat's purr vibrates between 25 and 150 Hz - frequencies linked to bone and tissue healing.",
    "Dogs' noses have up to 300 million scent receptors compared to about 6 million in humans.",
    "Sea otters hold hands while sleeping so they don't drift apart in ocean currents.",
    "Penguins propose to their mates by presenting them with a smooth pebble.",
    "Hummingbirds are the only birds able to fly backward and upside down.",
    "Butterflies taste food using sensors on their feet.",
    "Ants can carry up to 50 times their own body weight.",
    "Trees in a forest share nutrients underground through fungal Wood Wide Web networks.",
    "Bamboo is actually a giant grass and some species can grow nearly a meter in a single day.",
    "Sunflowers track the sun while young, then face east once mature to warm up faster for bees.",
    "Earth's atmosphere scatters short blue wavelengths of sunlight more than red, making the sky blue.",
    "Rainbows are actually full circles; the ground just blocks the bottom half from our view.",
    "Mount Everest grows roughly 4 millimeters taller each year due to tectonic plate movement.",
    "The Pacific Ocean is wider than the entire Moon's diameter.",
    "More than 80% of Earth's oceans remain unmapped and unexplored in detail.",
    "Antarctica is technically the world's largest desert because it receives very little precipitation.",
    "Iceland has no mosquitoes at all due to its rapid freeze-thaw cycles.",
    "Japan has more vending machines per capita than almost any country - selling everything from ramen to umbrellas.",
    "Finland has more saunas than cars.",
    "Switzerland's flag and Vatican City's flag are the only two square national flags in the world.",
    "The shortest commercial flight in the world - between two Scottish islands - lasts under 90 seconds.",
    "Oxford University is older than the Aztec Empire.",
    "Cleopatra lived closer in time to the Moon landing than to the building of the Great Pyramid.",
    "Woolly mammoths were still alive on Wrangel Island when the Great Pyramid was built.",
    "The printing press cut the cost of books by over 80% within decades of its invention.",
    "Paper was invented in Han Dynasty China around 105 CE.",
    "The compass was originally used for fortune-telling before sailors adopted it for navigation.",
    "Post-it Notes were invented by accident when a scientist created a weak, reusable adhesive.",
    "Velcro was inspired by burrs sticking to a Swiss engineer's dog after a walk in 1941.",
    "Bubble wrap was originally marketed in 1957 as textured 3D wallpaper.",
    "Slinky was invented accidentally when a naval engineer dropped a tension spring and watched it walk.",
    "Microwave ovens were discovered after a radar engineer noticed a chocolate bar melted in his pocket.",
    "Popsicles were invented by an 11-year-old who left a stirring stick in soda water on a freezing porch.",
    "Potato chips were created in 1853 when a chef sliced potatoes paper-thin for a picky customer.",
    "Sandwiches were popularized by the 4th Earl of Sandwich so he could eat without leaving his card table.",
    "Pizza Margherita's red tomato, white mozzarella, and green basil mirror the Italian flag.",
    "Ketchup was originally a fermented Asian fish sauce called ke-tsiap before tomatoes were added.",
    "Vanilla is the only edible fruit of the orchid family - and the second most expensive spice.",
    "Cinnamon comes from the dried inner bark of Cinnamomum trees.",
    "Cashews grow hanging off the bottom of a fruit called a cashew apple.",
    "Pistachios are actually seeds of a fruit, and their shells split naturally as they ripen.",
    "White chocolate contains cocoa butter but zero cocoa solids.",
    "Chewing sugar-free gum after a meal stimulates saliva that neutralizes enamel-eroding acids.",
    "Brushing your teeth 30 minutes after acidic foods protects softened enamel better than brushing right away.",
    "Yawning helps cool your brain slightly by drawing in cooler air and increasing blood flow.",
    "Laughing for 10-15 minutes burns around 10 to 40 calories and boosts endorphins.",
    "Listening to music you love releases dopamine in the brain's reward center.",
    "Singing in the shower sounds better because hard bathroom tiles act as natural reverb and boost bass.",
    "Your voice sounds different on recordings because you normally hear it through skull bone conduction too.",
    "Left-handed people make up roughly 10% of the global population.",
    "Most people blink about 15 to 20 times per minute - except when staring at screens, where it drops by half.",
    "Fingernails grow about 3 times faster than toenails, and faster on your dominant hand.",
    "Humans share about 60% of their DNA with bananas and 99.9% with every other human.",
    "Your nose and ears never stop slowly lengthening with age due to gravity and cartilage changes.",
    "A sneeze can propel droplets at over 150 km/h - always sneeze into your elbow.",
    "Warm water plus soap for 20 seconds breaks apart virus lipid membranes far better than a quick rinse.",
    "Indoor plants like snake plants and pothos slightly improve room humidity and perceived calm.",
    "Opening a window for 5 minutes refreshes indoor CO2 levels, noticeably sharpening mental clarity.",
    "High indoor CO2 in closed classrooms or offices can drop decision-making performance by 15%.",
    "Keeping a tiny checklist of 3 top priorities beats a 20-item to-do list for actual completion.",
    "The 2-minute rule: if a small task takes under 2 minutes, doing it immediately prevents mental clutter.",
    "Preparing tomorrow's clothes or bag the night before cuts morning decision fatigue.",
    "Cold showers for 30 seconds at the end of a warm shower trigger a brisk norepinephrine alertness boost.",
    "Stretching your calves and hips for 3 minutes relieves lower-back stiffness from long lectures.",
    "Keeping your monitor top edge at eye level prevents neck strain far better than posture reminders.",
    "Drinking electrolyte-rich fluids beats plain water alone after heavy sweating in summer heat.",
    "A pinch of baking soda in boiling water makes hard-boiled eggs peel effortlessly.",
    "Rubbing stainless steel under cold water removes garlic and onion odor from your hands.",
    "Putting a wooden spoon across a boiling pot breaks surface bubbles and helps prevent boil-overs.",
    "Toasting whole spices dry for 30 seconds unlocks aromatic oils you can't get from raw spices.",
    "Storing herbs like coriander upright in a glass of water in the fridge keeps them fresh for a week.",
    "Reheating pizza in a covered skillet with 2 drops of water keeps the crust crisp and cheese melty.",
    "Sharing a meal with friends releases oxytocin and makes food taste measurably better!"
  ];

  function readState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Number.isSafeInteger(Number(parsed.orderId))) return null;
      if (parsed.startedAt && Date.now() - Number(parsed.startedAt) > MAX_AGE_MS) {
        window.localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function writeState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function clearState(orderId) {
    try {
      if (orderId == null) {
        window.localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const cur = readState();
      if (cur && Number(cur.orderId) === Number(orderId)) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {}
  }

  function sitePath(rel) {
    if (window.trayComponents && typeof window.trayComponents.siteUrl === "function") {
      return window.trayComponents.siteUrl(rel);
    }
    const clean = String(rel || "").replace(/^\/+/, "");
    return "/" + clean;
  }

  function mountSquaresOrb(container, size) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "-1.22 -1.22 2.44 2.44");
    svg.setAttribute("aria-hidden", "true");
    svg.style.display = "block";
    container.innerHTML = "";
    container.appendChild(svg);

    const COUNT = size < 90 ? 52 : 96;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const pts = [];
    const rects = [];
    for (let i = 0; i < COUNT; i += 1) {
      const y = 1 - (i / (COUNT - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      pts.push({ x: Math.cos(theta) * r, y: y, z: Math.sin(theta) * r });
      const rect = document.createElementNS(svgNS, "rect");
      rect.setAttribute("rx", "0.012");
      rect.setAttribute("fill", "currentColor");
      svg.appendChild(rect);
      rects.push(rect);
    }

    const tiltRad = (20 * Math.PI) / 180;
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);
    let rafId = null;
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();

    function frame(now) {
      const t = (now - start) / 1000;
      const rotY = t * 0.92;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);

      // Spiraling working wave across the 3D square lattice
      const spiralLat = Math.sin(t * 1.1) * 1.05;
      const spiralLon = t * 2.9;
      const sx = Math.cos(spiralLat) * Math.cos(spiralLon);
      const sy = Math.sin(spiralLat);
      const sz = Math.cos(spiralLat) * Math.sin(spiralLon);

      for (let i = 0; i < COUNT; i += 1) {
        const p = pts[i];
        const rx = p.x * cosY + p.z * sinY;
        const rz0 = -p.x * sinY + p.z * cosY;
        const ry = p.y * cosT - rz0 * sinT;
        const rz = p.y * sinT + rz0 * cosT;

        const align = Math.max(0, (rx * sx + ry * sy + rz * sz - 0.5) / 0.5);
        const boost = align * align;
        const depth = (rz + 1.45) / 2.45;
        const s = (size < 90 ? 0.072 : 0.048) + depth * (size < 90 ? 0.068 : 0.054) + boost * 0.052;
        const op = Math.min(1, 0.16 + depth * 0.72 + boost * 0.35);

        const el = rects[i];
        el.setAttribute("x", (rx - s / 2).toFixed(4));
        el.setAttribute("y", (ry - s / 2).toFixed(4));
        el.setAttribute("width", s.toFixed(4));
        el.setAttribute("height", s.toFixed(4));
        el.setAttribute("fill-opacity", op.toFixed(3));
      }
      if (typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(frame);
      }
    }

    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(frame);
    } else {
      frame(start);
    }

    return {
      destroy() {
        if (rafId && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        rafId = null;
      }
    };
  }

  function createTickSvg(size) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "3");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const poly = document.createElementNS(svgNS, "polyline");
    poly.setAttribute("points", "20 6 9 17 4 12");
    poly.setAttribute("class", "tray-tick-stroke");
    svg.appendChild(poly);
    return svg;
  }

  // Active expanded card controller (used on student/confirmation.html)
  let cardController = null;

  function mountWaitingCard(hostEl, order) {
    if (!hostEl || !order || !order.id) return null;

    const orderId = Number(order.id);
    const existing = readState();
    const startedAt = (existing && Number(existing.orderId) === orderId && existing.startedAt)
      ? Number(existing.startedAt)
      : Date.now();

    writeState({
      orderId: orderId,
      orderNumber: order.order_number || "#" + orderId,
      canteenName: order.canteen_name || "Charts and Juice",
      startedAt: startedAt,
      status: "waiting"
    });

    if (cardController && cardController.orderId === orderId && hostEl.dataset.waitMounted === "1") {
      return cardController;
    }
    if (cardController) {
      cardController.destroy();
      cardController = null;
    }

    hostEl.hidden = false;
    hostEl.dataset.waitMounted = "1";
    hostEl.innerHTML = "";

    const card = document.createElement("div");
    card.className = "tray-wait-card";

    const topRow = document.createElement("div");
    topRow.className = "tray-wait-top";
    const badge = document.createElement("span");
    badge.className = "tray-wait-eyebrow";
    badge.textContent = "Hang tight";
    const countdown = document.createElement("span");
    countdown.className = "tray-wait-timer";
    topRow.appendChild(badge);
    topRow.appendChild(countdown);

    const orbStage = document.createElement("div");
    orbStage.className = "tray-wait-orb-stage";
    const orbSpinner = document.createElement("div");
    orbSpinner.className = "tray-orb-spiral-wrap";
    const orbMount = document.createElement("div");
    orbMount.className = "tray-orb-mount";
    orbSpinner.appendChild(orbMount);

    const tickWrap = document.createElement("div");
    tickWrap.className = "tray-wait-tick-circle";
    tickWrap.appendChild(createTickSvg(54));

    orbStage.appendChild(orbSpinner);
    orbStage.appendChild(tickWrap);

    const headline = document.createElement("h2");
    headline.className = "tray-wait-headline";
    headline.textContent = STATUS_MESSAGES[0];

    const guarantee = document.createElement("p");
    guarantee.className = "tray-wait-guarantee";
    guarantee.textContent = "Give us up to 2.5 minutes and you are confirmed for sure. Go browse the menu or play a quick game - we will ping you the second it is in.";

    const actions = document.createElement("div");
    actions.className = "tray-wait-actions";
    const menuLink = document.createElement("a");
    menuLink.className = "btn btn-primary";
    menuLink.href = sitePath("index.html");
    menuLink.textContent = "Browse the menu";
    const gamesLink = document.createElement("a");
    gamesLink.className = "btn btn-secondary";
    gamesLink.href = sitePath("student/games.html");
    gamesLink.textContent = "Play a quick game";
    actions.appendChild(menuLink);
    actions.appendChild(gamesLink);

    const factBox = document.createElement("div");
    factBox.className = "tray-fact-box";
    factBox.setAttribute("role", "button");
    factBox.setAttribute("tabindex", "0");
    factBox.setAttribute("title", "Tap for next fact");

    const factMeta = document.createElement("div");
    factMeta.className = "tray-fact-meta";
    const factLabel = document.createElement("span");
    factLabel.textContent = "Quick one while you wait";
    const factCounter = document.createElement("span");
    factCounter.className = "tray-fact-counter";
    factMeta.appendChild(factLabel);
    factMeta.appendChild(factCounter);

    const factText = document.createElement("p");
    factText.className = "tray-fact-text";

    const track = document.createElement("div");
    track.className = "tray-fact-track";
    const fill = document.createElement("div");
    fill.className = "tray-fact-fill";
    track.appendChild(fill);

    factBox.appendChild(factMeta);
    factBox.appendChild(factText);
    factBox.appendChild(track);

    card.appendChild(topRow);
    card.appendChild(orbStage);
    card.appendChild(headline);
    card.appendChild(guarantee);
    card.appendChild(actions);
    card.appendChild(factBox);
    hostEl.appendChild(card);

    const orbCtrl = mountSquaresOrb(orbMount, 192);
    let statusIdx = 0;
    let factIdx = Math.floor(Math.random() * FACTS.length);
    let factElapsed = 0;
    let confirmed = false;

    function updateCountdown() {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const left = Math.max(0, COUNTDOWN_SECONDS - elapsedSec);
      const m = Math.floor(left / 60);
      const s = String(left % 60).padStart(2, "0");
      countdown.textContent = left > 0 ? (m + ":" + s + " left") : "Any moment now";
    }

    function renderFact(fade) {
      factCounter.textContent = "Fact " + ((factIdx % FACTS.length) + 1) + " / " + FACTS.length;
      factElapsed = 0;
      fill.style.width = "0%";
      if (!fade) {
        factText.textContent = FACTS[factIdx];
        return;
      }
      factText.classList.add("is-fading");
      setTimeout(() => {
        factText.textContent = FACTS[factIdx];
        factText.classList.remove("is-fading");
      }, 220);
    }

    updateCountdown();
    renderFact(false);

    const nextFact = () => {
      if (confirmed) return;
      factIdx = (factIdx + 1) % FACTS.length;
      renderFact(true);
    };
    factBox.addEventListener("click", nextFact);
    factBox.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        nextFact();
      }
    });

    const statusInterval = setInterval(() => {
      if (confirmed) return;
      statusIdx = (statusIdx + 1) % STATUS_MESSAGES.length;
      headline.classList.add("is-fading");
      setTimeout(() => {
        if (confirmed) return;
        headline.textContent = STATUS_MESSAGES[statusIdx];
        headline.classList.remove("is-fading");
      }, 220);
    }, 2600);

    const timerInterval = setInterval(() => {
      if (!confirmed) updateCountdown();
    }, 1000);

    const factInterval = setInterval(() => {
      if (confirmed) return;
      factElapsed += 200;
      fill.style.width = Math.min(100, (factElapsed / FACT_INTERVAL_MS) * 100) + "%";
      if (factElapsed >= FACT_INTERVAL_MS) {
        nextFact();
      }
    }, 200);

    cardController = {
      orderId: orderId,
      markConfirmed() {
        if (confirmed) return;
        confirmed = true;
        clearInterval(statusInterval);
        clearInterval(timerInterval);
        clearInterval(factInterval);
        orbStage.classList.add("is-confirmed");
        badge.textContent = "You are all set";
        badge.classList.add("is-confirmed");
        countdown.textContent = "Verified";
        headline.textContent = "Kitchen took your order!";
        guarantee.textContent = "Your receipt and UTR are ready below. See you at the counter.";
        factBox.hidden = true;
        clearState(orderId);
      },
      destroy() {
        clearInterval(statusInterval);
        clearInterval(timerInterval);
        clearInterval(factInterval);
        if (orbCtrl) orbCtrl.destroy();
        hostEl.dataset.waitMounted = "0";
      }
    };

    return cardController;
  }

  function initFloatingOrb() {
    if (typeof document === "undefined" || !document.body) return;
    if (!document.body.classList.contains("student-page") && !document.body.classList.contains("home-page")) return;

    const state = readState();
    if (!state || !state.orderId) return;

    // On confirmation.html for the same order, the expanded waiting card or receipt is already visible.
    const path = String(window.location.pathname || "");
    if (path.endsWith("/confirmation.html")) {
      const urlId = Number(new URLSearchParams(window.location.search).get("order_id"));
      if (urlId === Number(state.orderId)) {
        if (state.status === "confirmed") clearState(state.orderId);
        return;
      }
    }

    if (document.getElementById("tray-float-orb-btn")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "tray-float-orb-btn";
    btn.className = "tray-float-orb";
    btn.setAttribute("aria-label", "Order confirmation in progress");

    const spiralWrap = document.createElement("div");
    spiralWrap.className = "tray-float-spiral-wrap";
    const orbMount = document.createElement("div");
    orbMount.className = "tray-float-orb-mount";
    spiralWrap.appendChild(orbMount);

    const tickWrap = document.createElement("div");
    tickWrap.className = "tray-float-tick-wrap";
    tickWrap.appendChild(createTickSvg(30));

    btn.appendChild(spiralWrap);
    btn.appendChild(tickWrap);
    document.body.appendChild(btn);

    const orbCtrl = mountSquaresOrb(orbMount, 46);
    let isConfirmed = state.status === "confirmed";
    let pollTimer = null;

    function applyConfirmedVisual(notifyUser) {
      isConfirmed = true;
      btn.classList.add("is-confirmed");
      btn.setAttribute("aria-label", "Order confirmed! Click to view your receipt");
      writeState(Object.assign({}, state, { status: "confirmed" }));
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (notifyUser && window.trayNotify && typeof window.trayNotify.push === "function") {
        window.trayNotify.push(
          "Kitchen got your order!",
          (state.orderNumber || "#" + state.orderId) + " is locked in. Tap the green tick for your receipt.",
          { type: "success", sound: true, duration: 7000 }
        );
      }
    }

    if (isConfirmed) {
      applyConfirmedVisual(false);
    }

    btn.addEventListener("click", () => {
      const target = sitePath("student/confirmation.html") + "?order_id=" + encodeURIComponent(state.orderId) + (isConfirmed ? "#qr-receipt-panel" : "");
      if (isConfirmed) {
        clearState(state.orderId);
      }
      if (orbCtrl) orbCtrl.destroy();
      window.location.href = target;
    });

    async function pollStatus() {
      if (isConfirmed || !window.trayApi || typeof window.trayApi.get !== "function") return;
      try {
        const res = await window.trayApi.get("/orders/" + state.orderId);
        const order = res && res.data;
        if (!order) return;
        const pay = String(order.payment_status || "").toLowerCase();
        const st = String(order.order_status || "").toLowerCase();
        if (["paid", "captured", "completed", "success"].includes(pay) || ["received", "preparing", "ready", "collected"].includes(st)) {
          applyConfirmedVisual(true);
        } else if (pay === "failed" || st === "cancelled") {
          clearState(state.orderId);
          if (pollTimer) clearInterval(pollTimer);
          if (orbCtrl) orbCtrl.destroy();
          btn.remove();
        }
      } catch (_) {}
    }

    if (!isConfirmed) {
      pollStatus();
      pollTimer = setInterval(pollStatus, 4000);
    }

    activeFloatCleanup = function () {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (orbCtrl) {
        orbCtrl.destroy();
      }
    };
  }

  window.trayWaitOrb = {
    mountWaitingCard: mountWaitingCard,
    initFloatingOrb: initFloatingOrb,
    clearState: clearState,
    readState: readState,
    FACTS_COUNT: FACTS.length
  };

  let activeFloatCleanup = null;
  function cleanupAll() {
    if (cardController) {
      try { cardController.destroy(); } catch (_) {}
      cardController = null;
    }
    if (activeFloatCleanup) {
      try { activeFloatCleanup(); } catch (_) {}
      activeFloatCleanup = null;
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", cleanupAll);
    window.addEventListener("unload", cleanupAll);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initFloatingOrb);
    } else {
      setTimeout(initFloatingOrb, 0);
    }
  }
})();
