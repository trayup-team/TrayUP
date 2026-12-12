/* Client-side script for TrayUP student (game over overlay). */
(() => {
  "use strict";

  const LINES = {
  "memory": [
    "Wrong tray. The 3rd floor is filing a complaint.",
    "They asked for chai and you served pure confusion.",
    "The canteen counter has seen better shifts.",
    "Order mixed up—your apron has been revoked.",
    "Even the samosa looked disappointed in that tray.",
    "Close enough does not work when someone ordered Maggi.",
    "That tray was a bold improvisation nobody asked for.",
    "The lunch rush just won by knockout.",
    "You memorized the order right up until you didn't.",
    "Customer walked away questioning their lunch choices.",
    "Three items on the ticket and you invented a fourth.",
    "The kitchen staff would like a quiet word with you."
  ],
  "snake": [
    "That was a brave attempt to prove walls are load-bearing.",
    "Your snake has officially retired from your leadership.",
    "The apple is unharmed; your reputation is not.",
    "You maneuvered like the arrow keys were a rumor.",
    "The Game Over screen is putting in overtime for you.",
    "You gave the snake a very short internship.",
    "That was a direct deposit into the wall’s ego.",
    "Your reptile had one job and chose interpretive dance.",
    "The scoreboard has decided to look away.",
    "You turned a classic into a cautionary slideshow.",
    "The snake’s last thought was probably “bold choice.”",
    "You’ve discovered a new speed category: instant regret.",
    "The wall didn’t chase you; it didn’t have to.",
    "Your snake has filed for early retirement, permanently.",
    "That run was sponsored by poor spatial judgment.",
    "The apple survived; the snake became a memory.",
    "You played like the screen was a conspiracy.",
    "The Game Over chime sounds suspiciously relieved.",
    "You’ve added “wall inspector” to your resume.",
    "The snake would like its brief life back, please.",
    "That was less a strategy and more a panic with direction.",
    "You’ve made the wall feel appreciated.",
    "The snake has entered the “why did I trust you” phase.",
    "Your run was short, sweet, and completely avoidable.",
    "The controls worked; that’s the awkward part.",
    "You’ve unlocked the “oops, I did it immediately” badge.",
    "The apple was a snack; the wall was a statement.",
    "Your snake died with unfinished business: all of it.",
    "The score screen is writing a condolence card.",
    "You navigated like the map was upside down and on fire.",
    "The wall says you’re a loyal customer.",
    "Your snake’s biography will be one paragraph.",
    "You’ve proven that confidence and accuracy are unrelated.",
    "That was a beautiful example of “not like that.”",
    "The snake has requested a new operator and a lawyer.",
    "You’ve turned a one-button game into a personality test.",
    "The apple is fine; the wall is thriving; you’re questionable.",
    "Your reptile died of natural causes: you.",
    "That run was a masterclass in missing the obvious.",
    "The Game Over screen has started charging rent.",
    "You’ve made the snake’s funeral a closed-casket affair.",
    "The wall didn’t even have to try.",
    "Your reflexes showed up, but they forgot their glasses.",
    "That was a short story titled “Anyway, I Turned Left.”",
    "The snake would like to be excluded from your next attempt.",
    "You’ve unlocked “Wall: The Musical.”",
    "Your score is being held for its own safety.",
    "The apple was innocent; you were the plot twist.",
    "You played like the arrow keys were suggestions.",
    "The snake has left a one-star review of your guidance.",
    "That was a flawless run if failure was the stretch goal.",
    "You’ve made the wall look like a career move.",
    "The snake’s last meal was a fruit and a bad decision.",
    "Your run had all the grace of a dropped stapler.",
    "The Game Over screen is now your most frequent contact.",
    "You’ve turned the snake into a brief anecdote.",
    "The wall appreciates your commitment to collision.",
    "Your reptile has entered the witness protection program.",
    "That was a speedrun through “should have stopped.”",
    "The apple is thriving; the snake is not; the wall is undefeated.",
    "You’ve made “one more try” sound like a threat.",
    "The snake would like a moment of silence and a different human.",
    "Your navigation skills are a bold artistic statement.",
    "That was a direct hit on the wall’s self-esteem—positive.",
    "The Game Over screen has started taking notes.",
    "You’ve unlocked “Oops, I Forgot the Point.”",
    "The snake died as it lived: following questionable orders.",
    "Your score is a rounding error with ambitions.",
    "The wall says thanks for the forehead kiss.",
    "You played like the fruit was optional and walls were magnetic.",
    "That was a short film about premature termination.",
    "The snake’s family has declined to comment.",
    "You’ve made the easy setting feel like a myth.",
    "The apple survived; the wall got a promotion.",
    "Your run was a warning label in motion.",
    "The snake has requested a transfer to a screensaver.",
    "You’ve unlocked “Wall, But With Extra Confidence.”",
    "That was a masterclass in ignoring the obvious.",
    "The Game Over screen is considering a loyalty program.",
    "Your snake has become a case study in trust issues.",
    "You’ve made the wall feel seen.",
    "The snake would like its final five seconds reviewed by a committee.",
    "Your strategy was “vibes”; the wall was “physics.”",
    "That run was brief, tragic, and entirely your fault.",
    "The apple is fine; your decision-making is under investigation.",
    "You’ve unlocked “Self-Checkout: Reptile Edition.”",
    "The snake has filed a complaint with the department of bad ideas.",
    "Your reflexes are fast; your judgment is faster.",
    "The wall didn’t move; your plans did—out the window.",
    "You played like the game was a rumor you half-remembered.",
    "That was a beautiful tribute to not paying attention.",
    "The snake’s obituary is shorter than the loading screen.",
    "You’ve made the Game Over screen feel like a rescue.",
    "The apple was a trap; you were the whole trap.",
    "Your run was a brief candle, mostly smoke and regret.",
    "The snake has requested a new hobby and a new pilot.",
    "You’ve unlocked “Wall Again, But Sadder.”",
    "That was a masterclass in premature celebration.",
    "The wall sends a thank-you note and a restraining order.",
    "Your snake died doing what it loved: trusting you.",
    "You’ve turned a simple game into a public service announcement.",
    "The snake would like a refund on its reflexes.",
    "Your score is a polite way of saying “no.”",
    "That run was a short story with a predictable ending.",
    "The apple is unharmed; the snake is a memory; you’re the suspect.",
    "You’ve unlocked “Oops, All Bad Choices.”",
    "The wall has named you customer of the month.",
    "Your snake has entered the “find out” phase of “mess around.”",
    "That was a flawless demonstration of poor impulse control.",
    "The Game Over screen has started sending postcards.",
    "You’ve made the snake nostalgic for the menu.",
    "The wall didn’t flinch; it didn’t have to.",
    "Your run was a brief internship at failure.",
    "The snake has requested a new operator with depth perception.",
    "You’ve unlocked “Wall: Director’s Cut, Extended Edition.”",
    "That was a speedrun to the “you tried” screen.",
    "The apple survived; the snake didn’t; the wall is thriving.",
    "Your reflexes arrived late and left a bad review.",
    "You played like the controls were a rumor.",
    "The snake has left the chat and the mortal coil.",
    "You’ve made the wall look patient.",
    "That run was a cautionary tale with a score attached.",
    "The snake would like its dignity mailed to the next of kin.",
    "Your navigation skills are a cry for help in pixel form.",
    "You’ve unlocked “Self-Deletion: The Quick Way.”",
    "The apple is innocent; the wall is smug; you’re the common factor.",
    "That was a masterclass in avoiding success.",
    "The snake has requested a new game and a new you.",
    "You’ve made failure look like a reflex.",
    "The wall says “same time tomorrow?” and means it.",
    "Your snake died young, confused, and full of potential.",
    "That was a beautiful tribute to bad planning.",
    "The Game Over screen is now a family tradition.",
    "You’ve unlocked “Wall, But Make It Tragic.”",
    "The snake would like a moment of silence and a better pilot.",
    "Your run was a short story titled “Anyway, I Panicked.”",
    "The apple is fine; the snake is gone; your pride is in ICU.",
    "You’ve made the wall feel like a career choice.",
    "That was a flawless run if the goal was embarrassment.",
    "The snake has requested a transfer to a less dangerous game.",
    "You’ve turned the snake into a brief lesson in humility.",
    "The wall didn’t chase you; it just waited like a professional.",
    "Your score is a polite suggestion that you stop.",
    "That run was a masterclass in unnecessary risk.",
    "The snake’s last words were “surely not.”",
    "You’ve unlocked “Oops, I Forgot How Corners Work.”",
    "The apple survived; the wall got a promotion; you got a lesson.",
    "Your reflexes are impressive if the goal was chaos.",
    "That was a speedrun through the five stages of regret.",
    "The snake has filed a restraining order against your decisions.",
    "You’ve made the Game Over screen feel overworked.",
    "The wall says thanks for the visit and please stop.",
    "Your snake died doing what it loved: following bad instructions.",
    "That was a short film about the dangers of confidence.",
    "The apple is fine; the snake is a cautionary meme.",
    "You’ve unlocked “Wall: The Reckoning.”",
    "Your run was a brief candle in a room full of walls.",
    "The snake has requested a new hobby and a new brain trust.",
    "You’ve made “simple” look like a challenge rating.",
    "The wall didn’t move; your luck did.",
    "That was a beautiful demonstration of “not it.”",
    "The snake would like its last five seconds back, please.",
    "You’ve turned a classic into a public embarrassment.",
    "The apple was bait; the wall was the punchline; you were the volunteer.",
    "Your navigation skills are a bold interpretation of “left.”",
    "That run was a masterclass in missing the point.",
    "The snake has entered the afterlife with questions.",
    "You’ve unlocked “Oops, I Ate Myself: Deluxe Edition.”",
    "The wall sends its condolences to your score.",
    "Your snake died with its boots on and its head somewhere else.",
    "That was a flawless execution of the wrong plan.",
    "The Game Over screen has started recommending you to friends.",
    "You’ve made the snake’s life a very short documentary.",
    "The wall didn’t even break a sweat.",
    "Your run was a brief moment of confidence followed by physics.",
    "The snake has requested a new operator and a map.",
    "You’ve unlocked “Wall, But With Feelings.”",
    "That was a speedrun to the “please stop” screen.",
    "The apple is unharmed; your pride is in critical condition.",
    "You played like the screen was a rumor and the wall was destiny.",
    "You’ve made the snake look betrayed in pixel form.",
    "The wall says you’re consistent, which is worse.",
    "That was a masterclass in ignoring feedback.",
    "The snake would like to be reincarnated as a rock.",
    "You’ve unlocked “Self-Deletion Speedrun: Any%.”",
    "Your snake died young, but at least it died confused.",
    "That run was a warning label with a score.",
    "The apple is fine; the snake is gone; you’re the common denominator.",
    "You played like the controls were a conspiracy theory.",
    "The snake has requested a new hobby and a new human.",
    "You’ve made failure look effortless and frequent.",
    "The wall didn’t move; your decision-making did.",
    "Your reflexes are dial-up in a fiber-optic world.",
    "That was a beautiful tribute to poor planning and worse execution.",
    "The snake would like a moment of silence and a better player.",
    "You’ve unlocked “Wall, But Make It Personal.”",
    "Your run was a short story titled “Anyway, I Started Turning.”",
    "The snake died doing what it loved: following bad instructions into a wall.",
    "You’ve made the Game Over screen feel like a mercy.",
    "The snake is gone; the wall is undefeated; you’re welcome."
  ],
  "flappy": [
    "Congratulations—you’ve taught a bird to hate pipes.",
    "The pipe was there first. You still lost the argument.",
    "Your bird lived a full two seconds. Legendary.",
    "Ah, the classic “tap until gravity wins” strategy.",
    "You didn’t lose; you donated your bird to science.",
    "Most people avoid pipes; you made it a personal mission.",
    "New record: fastest introduction to a pipe.",
    "Your bird forgot it had wings. Relatable.",
    "That pipe came out of nowhere—except on the entire screen.",
    "You were doing great until you started tapping like that.",
    "High score: briefly airborne.",
    "The bird wants its feathers back. And its dignity.",
    "You’ve mastered losing a game with one button.",
    "Don’t worry—the pipe was probably load-bearing anyway.",
    "You tapped, panicked, then tapped into a pipe.",
    "“Just one more flap” remains undefeated.",
    "Your reflexes are great at hitting pipes.",
    "Bird is fine (metaphorically); your pride is critical.",
    "Achievement unlocked: Pipe, But With Extra Steps.",
    "Consistently bad at the same bird—a talent.",
    "The bird didn’t die; it rage-quit your leadership.",
    "You’ve got a real future in disappointing poultry.",
    "That was less Flappy Bird and more “gravity simulator.”",
    "The pipe was bait. You were the whole fish.",
    "You played like the tap owed you money.",
    "The bird flew so badly it became a cautionary tale.",
    "Congratulations, you’ve invented a new way to hit a pipe.",
    "The pipe sends its regards.",
    "You had one job: flap. Not that.",
    "The bird has filed a complaint with HR.",
    "You’re not bad—you’re just aggressively consistent.",
    "That run was a warning label, not a game.",
    "The bird would like a refund on its wings.",
    "You’ve unlocked “Oops, All Pipes.”",
    "The pipe survived. Your dignity didn’t.",
    "You died as you lived: at full speed into a cylinder.",
    "Your strategy was bold: no strategy at all.",
    "The bird trusted you. Poor thing.",
    "That was a masterclass in unnecessary gravity.",
    "You’ve successfully made easy mode look hard.",
    "The pipe didn’t move. You did. Into it.",
    "Your bird is now a cautionary tale.",
    "Great run—if the goal was to end it quickly.",
    "You’ve got the spatial awareness of a falling brick.",
    "The bird called; it wants to be reassigned.",
    "That was not a loss, it was a public service announcement.",
    "You’ve discovered the fastest route to Game Over.",
    "The gap was right there. So was the pipe. You chose violence.",
    "Your bird has entered the afterlife confused.",
    "You played like the screen was optional.",
    "Congratulations on surviving long enough to embarrass yourself.",
    "The bird’s last words were “really?”",
    "You’ve set a new record for record-setting nothing.",
    "That was a beautiful failure. Truly architectural.",
    "You’ve got a gift for turning simple into tragic.",
    "The pipe appreciates your loyalty.",
    "Your bird died young, dumb, and full of pixels.",
    "You’ve mastered the art of the preventable mistake.",
    "The controls aren’t broken. You’re just creative.",
    "That was a speedrun—to disappointment.",
    "The bird didn’t lose; it escaped your leadership.",
    "You’ve unlocked “Pipe: The Sequel.”",
    "Your reflexes arrived late and left early.",
    "That run had everything except competence.",
    "The gap is fine. The bird is not. You’re questionable.",
    "You’ve made a one-button game look complicated.",
    "The bird has requested a new player. Anyone else.",
    "You played with confidence. Unfortunately.",
    "That was a textbook example of “don’t.”",
    "The pipe was lonely. You fixed that.",
    "You’ve turned a classic into a tragedy.",
    "The bird’s family has been notified. They’re disappointed.",
    "You didn’t just lose; you made it memorable.",
    "Your strategy was “vibes.” The vibes were wrong.",
    "The bird died doing what it loved: following you.",
    "You’ve got the survival instincts of a screensaver.",
    "That was less a run and more a resignation.",
    "The gap was a trap. You were the trap.",
    "You’ve achieved mediocrity at maximum speed.",
    "The bird would like a moment of silence. And a new pilot.",
    "You tapped into destiny. Destiny was a pipe.",
    "Your bird has become a warning to others.",
    "That was a flawless execution—of yourself.",
    "You’ve got one job and a talent for avoiding it.",
    "The bird didn’t stand a chance. Neither did your score.",
    "You’ve unlocked “Oops, I Did It Again.”",
    "The pipe says thanks for the visit.",
    "Your bird is now a lesson in humility.",
    "You played like the game was a suggestion.",
    "That was a bold choice. Wrong, but bold.",
    "The bird has entered its “why me” era.",
    "You’ve made the bird’s obituary very short.",
    "Your run was a love letter to bad decisions.",
    "The gap survived. The bird didn’t. You’re on thin ice.",
    "You’ve got the focus of a caffeinated squirrel.",
    "That was not a strategy; that was a cry for help.",
    "The bird would like to speak to your manager.",
    "You’ve unlocked “Pipe Again, Naturally.”",
    "Your bird died of embarrassment. Literally.",
    "You played like the pipe was a suggestion box.",
    "Congratulations—you’ve made the bird nostalgic for the menu.",
    "The bird has filed for workers’ compensation.",
    "You’ve got a real knack for ending things prematurely.",
    "That was a speedrun to regret.",
    "The pipe didn’t even try. You did all the work.",
    "Your bird is now a cautionary meme.",
    "You’ve mastered the “look ma, no planning” technique.",
    "The gap was innocent. The bird was not.",
    "You played like you owed the pipe money.",
    "That was a beautiful demonstration of “not it.”",
    "The bird would like a do-over and a different human.",
    "You’ve unlocked “Self-Checkout, Literally.”",
    "Your bird died with its boots on. And its beak.",
    "That was a masterclass in missing the point.",
    "The pipe has requested you stop visiting.",
    "You’ve got the decision-making skills of a coin flip.",
    "The bird didn’t die; it was liberated from your guidance.",
    "You played like the score was optional.",
    "That was a tragicomedy in one act.",
    "The bird has left a very negative review.",
    "You’ve turned “simple” into “why though.”",
    "The pipe sends a thank-you card.",
    "Your bird is now a ghost with trust issues.",
    "You’ve unlocked “Oops, All Pipes.”",
    "That was a flawless run—if you were trying to fail.",
    "The bird would like its last five seconds back.",
    "You’ve got the navigation skills of a broken GPS.",
    "The gap was bait. The pipe was the punchline.",
    "You played like the game was testing you. It was.",
    "The bird has entered the find-out phase.",
    "Congratulations on your participation trophy in self-sabotage.",
    "The bird’s last brain cell resigned.",
    "You’ve made a pixel bird look mortal. Impressive.",
    "That was a bold leap into the obvious.",
    "The pipe didn’t move; you just finally noticed it.",
    "Your bird has become a public safety campaign.",
    "You’ve unlocked “Pipe, But Faster.”",
    "That run was a short story with a bad ending.",
    "The bird would like to be excluded from this narrative.",
    "You played like the controls were interpretive dance.",
    "The bird died as it lived: overconfident and under-flapped.",
    "You’ve got a talent for finding the only pipe.",
    "That was a perfect example of “don’t do that.”",
    "The gap is fine. The bird is a memory. You’re on notice.",
    "You’ve unlocked “Self-Inflicted Game Over.”",
    "The bird has requested a transfer to a different game.",
    "Your reflexes are impressive—if the goal was chaos.",
    "That was a speedrun through the five stages of regret.",
    "The pipe was right there. So was your chance. Both missed.",
    "You played like the bird was on a suicide mission. Dark, but accurate.",
    "The bird’s obituary: “Died following a questionable leader.”",
    "You’ve made the menu screen look like a safe space.",
    "That was a masterclass in premature termination.",
    "The bird would like to haunt you, but it’s tired.",
    "You’ve unlocked “Pipe: Director’s Cut.”",
    "Your run was a brief candle. Mostly smoke.",
    "The gap survived. The bird didn’t. The pipe is thriving.",
    "You’ve got the survival skills of a houseplant in a closet.",
    "That was a flawless demonstration of poor impulse control.",
    "The bird has left the chat. Permanently.",
    "You’ve turned a classic into a public embarrassment.",
    "The pipe says “same time tomorrow?”",
    "Your bird is now a cautionary tale for other birds.",
    "That was a bold strategy. It failed immediately.",
    "The bird would like a refund on your reflexes.",
    "You’ve unlocked “Oops, I Flapped Into a Pipe.”",
    "That run was a short film about bad choices.",
    "The gap was innocent. You were the danger.",
    "You played like the screen was out to get you. It wasn’t.",
    "The bird has filed a restraining order against pipes.",
    "Congratulations—you’ve made the bird’s life meaningless.",
    "The pipe didn’t even flinch.",
    "You’ve got a gift for making simple things tragic.",
    "That was a speedrun to the “you tried” screen.",
    "The bird would like its dignity mailed to its next of kin.",
    "You’ve unlocked “Pipe, But With Feelings.”",
    "Your run was a brief moment of confidence followed by reality.",
    "The gap was a distraction. The pipe was the truth.",
    "You played like the game was a rumor.",
    "The bird has entered the “find out” stage of “mess around.”",
    "You’ve made a pixel bird look betrayed.",
    "The pipe sends its condolences. To itself.",
    "That was a masterclass in avoiding success.",
    "The bird would like to be reincarnated as anything else.",
    "You’ve unlocked “Self-Deletion Speedrun.”",
    "Your bird died young, but at least it died confused.",
    "That run was a warning label with a score.",
    "The gap is fine. The bird is gone. You’re the common factor.",
    "You played like the controls were a conspiracy theory.",
    "The bird has requested a new hobby. And a new you.",
    "Congratulations—you’ve made failure look effortless.",
    "The pipe didn’t move; your decision-making did.",
    "You’ve got the reflexes of a dial-up modem.",
    "That was a beautiful tribute to poor planning.",
    "The bird would like a moment of silence. And a better player.",
    "You’ve unlocked “Pipe, But Make It Tragic.”",
    "Your run was a short story titled “Anyway, I Started Flapping.”",
    "The bird died doing what it loved: following bad instructions.",
    "You’ve made the Game Over screen feel like a mercy.",
    "The bird is gone. The pipe is undefeated. You’re welcome."
  ],
  "dino": [
    "The T-Rex has decided you’re the extinction event.",
    "Your jump timing was a bold artistic choice.",
    "That cactus has a perfect win rate against you.",
    "The desert called; it wants its dignity back.",
    "You made a prehistoric runner look stationary.",
    "Your dino trusted the space bar. Fatal error.",
    "Another fossil for the museum of bad decisions.",
    "The pterodactyl sends a thank-you note for the free meal.",
    "You jumped like the cactus was a rumor.",
    "The high score remains a theoretical concept for you.",
    "Your dino has retired from competitive existence.",
    "The horizon is undefeated, and so is your inability.",
    "That run was a brief blip in the fossil record.",
    "You’ve proven tiny arms aren’t the problem—you are.",
    "The cactus appreciates the free publicity.",
    "Your reflexes are set to “museum exhibit.”",
    "The Game Over screen knows you by name now.",
    "You died in the desert; the cactus died laughing.",
    "The T-Rex has requested a less enthusiastic driver.",
    "You’ve turned a classic into a cautionary postcard.",
    "The space bar did its job; you didn’t.",
    "Your dino is now a cautionary tale for lizards.",
    "That cactus was a paid actor, and you fell for it.",
    "The scoreboard is considering a restraining order.",
    "You played like extinction was a personal goal.",
    "Another dino lost to your leadership style.",
    "The desert has filed a complaint about your driving.",
    "Your run was shorter than the loading blink.",
    "The pterodactyl says hi and thanks for the protein.",
    "You’ve mastered the “panic jump into danger” technique.",
    "The T-Rex would like its legs repossessed.",
    "Your strategy had confidence and zero evidence.",
    "The cactus was innocent; you were the collision.",
    "You’ve made “just jump” sound like rocket science.",
    "Your dino has entered the fossilized hall of shame.",
    "The Game Over screen is your most stable relationship.",
    "You ran like the ground was optional.",
    "That cactus didn’t even need to try.",
    "Your high score is a polite fiction.",
    "The desert says thanks for the free entertainment.",
    "Your dino is now a teaching aid for “what not to do.”",
    "You jumped with the confidence of someone who wasn’t looking.",
    "The cactus has requested a less eager opponent.",
    "Your reflexes are a rumor started by your ego.",
    "The T-Rex has filed for early extinction.",
    "Another noble dinosaur sacrificed to your timing.",
    "You’ve unlocked “Oops, I Forgot the Cactus Exists.”",
    "The scoreboard is writing your name in pencil.",
    "Your dino died of embarrassment, then the cactus finished the job.",
    "You played like the restart button was the goal.",
    "The desert has nominated you for “most predictable crash.”",
    "Your jump was a suggestion; gravity accepted it.",
    "The T-Rex wants a new operator and a map.",
    "You’ve made a simple runner look like a trap maze.",
    "The cactus says “same time tomorrow?” and means it.",
    "Your run was a brief candle in a windy desert.",
    "The dino’s family has requested privacy during this difficult score.",
    "You’ve turned “jump” into a philosophical question.",
    "The pterodactyl has added you to its meal plan.",
    "Your score is a rounding error with dreams.",
    "The T-Rex has started flinching before you press anything.",
    "You’ve got the timing of a broken metronome.",
    "The cactus didn’t move; your plans did—into it.",
    "Your dino is now a cautionary billboard.",
    "You played like the desert owed you an apology.",
    "The Game Over screen has started charging admission.",
    "Your reflexes arrived after the funeral.",
    "The high score is safe from you, and it knows it.",
    "You’ve made “one button” look like a conspiracy.",
    "The T-Rex has requested a transfer to a screensaver.",
    "Your dino ran like it was late for its own extinction.",
    "The cactus has a perfect record and a smug attitude.",
    "You’ve unlocked “Cactus: The Unskippable Cutscene.”",
    "Your jump timing is a form of performance art.",
    "The desert has started billing you for cactus repairs.",
    "Your dino is now a museum piece titled “Anyway, I Panicked.”",
    "The scoreboard has stopped making eye contact.",
    "You played like the ground was a rumor.",
    "The pterodactyl says thanks for the snack and the show.",
    "Your high score is a rumor you started.",
    "The T-Rex has decided to walk everywhere from now on.",
    "You’ve made the easy part look like a final exam.",
    "The cactus has won again, and it’s getting bored.",
    "Your run was a short story titled “Why Though.”",
    "The desert has requested you stop visiting its cacti.",
    "Your dino has filed a grievance with the space bar.",
    "You’ve unlocked “Oops, I Did It Immediately.”",
    "The Game Over screen is now a family friend.",
    "Your reflexes are fast; your decisions are faster.",
    "The T-Rex would like a refund on your guidance.",
    "Another dino lost to your “vibes-based” navigation.",
    "The cactus says you’re consistent, which is the problem.",
    "Your score is a polite way of saying “please stop.”",
    "You played like the restart button owed you money.",
    "The desert has named a crater after you.",
    "Your dino is now a warning label in a museum.",
    "The pterodactyl has started taking reservations.",
    "You’ve made “jump the cactus” sound like a myth.",
    "The scoreboard is considering early retirement.",
    "Your high score is being held for its own safety.",
    "The T-Rex has started giving you unsolicited advice.",
    "You’ve turned a runner into a standing-still simulator.",
    "The cactus has requested a more challenging opponent.",
    "Your dino is now a cautionary sticker on a laptop.",
    "The desert says thanks for the free comedy show.",
    "You jumped into the only obstacle in the area.",
    "The Game Over screen has started sending invoices.",
    "Your reflexes are dial-up in a fiber-optic world.",
    "The T-Rex has requested a new hobby and a new human.",
    "You’ve unlocked “Cactus, But With Extra Confidence.”",
    "Your run was a brief internship at extinction.",
    "The cactus didn’t flinch, and neither did your score.",
    "You’ve made the desert look crowded with bad choices.",
    "The dino’s obituary is one line: “He trusted the player.”",
    "Your high score is a rumor with commitment issues.",
    "The scoreboard has started hiding from you.",
    "You played like the space bar was a suggestion.",
    "The T-Rex has filed for workers’ compensation.",
    "Your jump timing is a cry for help in pixel form.",
    "The cactus says you’re welcome for the lesson.",
    "You’ve turned a classic into a public service announcement.",
    "The desert has requested a restraining order against your jumps.",
    "Your dino is now a cautionary tale for other reptiles.",
    "The pterodactyl says thanks for the free meal, again.",
    "You’ve unlocked “Oops, I Forgot How Legs Work.”",
    "The Game Over screen is now your most loyal companion.",
    "Your score is a polite fiction with a sad ending.",
    "You played like the cactus was a collectible.",
    "The T-Rex would like its dignity mailed to the museum.",
    "You’ve made “one more run” sound like a threat.",
    "Your dino has retired to a farm where nobody jumps.",
    "The cactus has started charging you rent.",
    "You’ve got the survival instincts of a houseplant.",
    "The desert has started a support group for your dinos.",
    "Your run was a brief candle, mostly smoke and cactus.",
    "The T-Rex has requested a new player with depth perception.",
    "You’ve unlocked “Cactus: Director’s Cut, Again.”",
    "Your high score is a rounding error with a helmet.",
    "The scoreboard has started writing condolences.",
    "You played like the ground was out to get you.",
    "The cactus has a better win rate than most pros.",
    "Your dino is now a cautionary meme with tiny arms.",
    "You’ve made “just press space” look like a group project.",
    "The desert says thanks for the free archaeology.",
    "Your reflexes showed up late and left a bad review.",
    "The T-Rex has started flinching at the menu screen.",
    "You’ve unlocked “Oops, All Bad Timing.”",
    "The Game Over screen has started recommending you to friends.",
    "Your score is a polite suggestion to try knitting.",
    "The cactus has started a fan club for your crashes.",
    "Your dino died doing what it loved: following bad instructions.",
    "The desert has named you “most likely to find a cactus.”",
    "You’ve turned a simple game into a personality test.",
    "The T-Rex would like a moment of silence and a better pilot.",
    "Your run was a short film about premature termination.",
    "The scoreboard has started charging you for screen time.",
    "You played like the restart button was a coping mechanism.",
    "The cactus has requested a less predictable opponent.",
    "Your high score is a rumor you tell at parties.",
    "The desert says thanks for the free lesson in gravity.",
    "You’ve made extinction look like a team sport.",
    "The T-Rex has requested a transfer to a less stressful game.",
    "Your dino is now a cautionary exhibit titled “Nope.”",
    "The Game Over screen has started sending postcards.",
    "Your jump timing is a bold interpretation of “now.”",
    "The cactus didn’t even need to flex.",
    "You’ve unlocked “Self-Inflicted Extinction: Deluxe.”",
    "The desert has started billing you for emotional damage.",
    "Your score is a polite way of saying “not today.”",
    "The T-Rex would like its tiny arms back, for pointing.",
    "You played like the cactus was a myth and the ground was lava.",
    "The scoreboard has started avoiding eye contact.",
    "Your dino is now a warning label on a cactus.",
    "The pterodactyl says thanks for the snack and the cardio.",
    "You’ve made “jump” sound like a complicated request.",
    "The desert has requested you stop leaving dino-shaped skid marks.",
    "Your reflexes are a rumor with good branding.",
    "The T-Rex has filed a complaint with the department of bad ideas.",
    "You’ve unlocked “Cactus, But Make It Personal.”",
    "Your high score is a polite fiction with commitment issues.",
    "The cactus has started taking victory laps.",
    "Your dino is now a cautionary tale for other pixels.",
    "You’ve turned a runner into a “why did I do that” simulator.",
    "The Game Over screen is now your most consistent achievement.",
    "Your run was a brief blip in the fossil record.",
    "The T-Rex has requested a new operator and a map.",
    "You’ve unlocked “Oops, I Forgot the Point of the Game.”",
    "The desert says thanks for the free entertainment and the cacti.",
    "Your score is a polite suggestion to take up breathing exercises.",
    "The cactus says you’re welcome for the humility lesson.",
    "You’ve made failure look like a reflex.",
    "The T-Rex has started writing its will before each run.",
    "Your dino is now a museum piece titled “Anyway, I Jumped.”",
    "The scoreboard has started charging you rent.",
    "You played like the space bar was a conspiracy theory.",
    "The desert has asked you to stop watering cacti with your dino.",
    "Your high score is a rumor with a tiny helmet.",
    "The cactus has filed for early retirement after dealing with you.",
    "You’ve made the Game Over screen feel like a rescue.",
    "The dino is gone; the cactus remains; your space bar is innocent."
  ]
};
  const HOLD_MS = 2000;
  const EXIT_URL = "/games";

  const decks = {};
  function nextLine(gameKey) {
    const pool = LINES[gameKey] || LINES.snake;
    if (!decks[gameKey] || decks[gameKey].length === 0) {
      const arr = pool.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      decks[gameKey] = arr;
    }
    return decks[gameKey].pop();
  }

  let root = null;
  let roastEl = null;
  let subEl = null;
  let scoreEl = null;
  let bestEl = null;
  let newBestEl = null;
  let playBtn = null;
  let exitBtn = null;
  let exitFill = null;
  let exitLabel = null;

  let visible = false;
  let shownAt = 0;
  let currentOnPlayAgain = null;
  let holdStart = 0;
  let holdRaf = 0;
  let holding = false;

  function ensureDOM() {
    if (root) return;

    const style = document.createElement("style");
    style.textContent = `
      .tgo-backdrop {
        position: fixed; inset: 0; z-index: 2147483500;
        display: none; align-items: center; justify-content: center;
        padding: 16px; box-sizing: border-box;
        background: rgba(10, 10, 14, 0.82);
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        color: #f4efe6;
        touch-action: none; user-select: none; -webkit-user-select: none;
      }
      .tgo-backdrop.open { display: flex; }
      .tgo-card {
        width: min(100%, 400px);
        background: #17161c;
        border: 3px solid #f4efe6;
        border-radius: 4px;
        box-shadow: 8px 8px 0 #000;
        overflow: hidden;
        box-sizing: border-box;
        animation: tgoPop 150ms cubic-bezier(0.2, 0.9, 0.3, 1.15);
      }
      @keyframes tgoPop {
        from { transform: scale(0.9); opacity: 0; }
        to { transform: scale(1); opacity: 1; }
      }
      .tgo-header {
        background: #dc2626;
        border-bottom: 3px solid #000;
        padding: 12px 18px;
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
      }
      .tgo-title {
        margin: 0; font-size: 26px; font-weight: 900; letter-spacing: 2px;
        color: #fffaf0; text-transform: uppercase;
        text-shadow: 3px 3px 0 #000;
      }
      .tgo-best-tag {
        display: none;
        background: #facc15; color: #111; border: 2px solid #000;
        box-shadow: 2px 2px 0 #000; padding: 3px 8px;
        font-size: 11px; font-weight: 900; letter-spacing: 0.8px;
        text-transform: uppercase; white-space: nowrap;
      }
      .tgo-best-tag.show { display: inline-block; }
      .tgo-body {
        padding: 16px 18px 18px;
        display: flex; flex-direction: column; gap: 13px;
      }
      .tgo-sub {
        margin: 0; font-size: 12px; font-weight: 700; letter-spacing: 0.5px;
        color: #9b97a8; text-transform: uppercase; text-align: left;
      }
      .tgo-scores {
        display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
      }
      .tgo-pill {
        background: #0e0d12; border: 2px solid #302e3a; border-radius: 3px;
        padding: 8px 10px; text-align: left;
      }
      .tgo-pill-lbl {
        display: block; font-size: 10px; font-weight: 800; text-transform: uppercase;
        letter-spacing: 1.4px; color: #9b97a8; margin-bottom: 2px;
      }
      .tgo-pill-val {
        display: block; font-size: 26px; font-weight: 900; color: #fffaf0;
        font-variant-numeric: tabular-nums; line-height: 1.1;
      }
      .tgo-pill-best .tgo-pill-val { color: #facc15; }
      .tgo-roast {
        background: #222029;
        border-left: 4px solid #facc15;
        padding: 10px 12px;
        text-align: left;
        font-size: 15px; line-height: 1.4; font-weight: 700;
        color: #f4efe6;
      }
      .tgo-actions {
        display: flex; flex-direction: column; gap: 10px;
      }
      .tgo-btn {
        position: relative; overflow: hidden;
        width: 100%; height: 46px; padding: 0 16px;
        border-radius: 3px; border: 3px solid #000;
        font-family: inherit;
        font-size: 16px; font-weight: 900; letter-spacing: 1.4px;
        text-transform: uppercase;
        cursor: pointer;
        touch-action: none; user-select: none; -webkit-user-select: none;
        -webkit-touch-callout: none;
        transition: transform 60ms ease, box-shadow 60ms ease, background 100ms ease;
      }
      .tgo-play {
        background: #facc15; color: #111;
        box-shadow: 0 5px 0 #000;
      }
      .tgo-play:hover { background: #fde047; }
      .tgo-play:active { transform: translateY(4px); box-shadow: 0 1px 0 #000; }
      .tgo-exit {
        background: #272530; color: #f4efe6;
        box-shadow: 0 4px 0 #000;
      }
      .tgo-exit:hover { background: #322f3e; }
      .tgo-exit:active { transform: translateY(2px); box-shadow: 0 2px 0 #000; }
      .tgo-exit-fill {
        position: absolute; inset: 0; width: 0%;
        background: #dc2626;
        pointer-events: none; z-index: 0;
      }
      .tgo-exit-lbl {
        position: relative; z-index: 1;
      }
    `;
    document.head.appendChild(style);

    root = document.createElement("div");
    root.className = "tgo-backdrop";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Game Over");

    const card = document.createElement("div");
    card.className = "tgo-card";

    const header = document.createElement("div");
    header.className = "tgo-header";

    const title = document.createElement("h2");
    title.className = "tgo-title";
    title.textContent = "GAME OVER";

    newBestEl = document.createElement("span");
    newBestEl.className = "tgo-best-tag";
    newBestEl.textContent = "NEW BEST";

    header.append(title, newBestEl);

    const body = document.createElement("div");
    body.className = "tgo-body";

    subEl = document.createElement("p");
    subEl.className = "tgo-sub";

    const scores = document.createElement("div");
    scores.className = "tgo-scores";

    const p1 = document.createElement("div");
    p1.className = "tgo-pill";
    const p1l = document.createElement("span");
    p1l.className = "tgo-pill-lbl"; p1l.textContent = "SCORE";
    scoreEl = document.createElement("span");
    scoreEl.className = "tgo-pill-val"; scoreEl.textContent = "0";
    p1.append(p1l, scoreEl);

    const p2 = document.createElement("div");
    p2.className = "tgo-pill tgo-pill-best";
    const p2l = document.createElement("span");
    p2l.className = "tgo-pill-lbl"; p2l.textContent = "BEST";
    bestEl = document.createElement("span");
    bestEl.className = "tgo-pill-val"; bestEl.textContent = "0";
    p2.append(p2l, bestEl);

    scores.append(p1, p2);

    roastEl = document.createElement("div");
    roastEl.className = "tgo-roast";

    const actions = document.createElement("div");
    actions.className = "tgo-actions";

    playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "tgo-btn tgo-play";
    playBtn.textContent = "PLAY AGAIN";

    exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = "tgo-btn tgo-exit";
    exitFill = document.createElement("span");
    exitFill.className = "tgo-exit-fill";
    exitLabel = document.createElement("span");
    exitLabel.className = "tgo-exit-lbl";
    exitLabel.textContent = "Exit";
    exitBtn.append(exitFill, exitLabel);

    actions.append(playBtn, exitBtn);
    body.append(subEl, scores, roastEl, actions);
    card.append(header, body);
    root.appendChild(card);
    document.body.appendChild(root);

    // Stop clicks on overlay from leaking into underlying game canvas
    root.addEventListener("pointerdown", e => e.stopPropagation());
    root.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });

    playBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      triggerPlayAgain();
    });

    function cancelHold() {
      holding = false;
      holdStart = 0;
      if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
      exitFill.style.width = "0%";
      exitLabel.textContent = "Exit";
    }

    function stepHold(now) {
      if (!holding) return;
      const elapsed = now - holdStart;
      const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
      exitFill.style.width = pct.toFixed(1) + "%";
      if (elapsed >= HOLD_MS) {
        holding = false;
        exitLabel.textContent = "Exiting...";
        window.location.href = EXIT_URL;
        return;
      }
      holdRaf = requestAnimationFrame(stepHold);
    }

    exitBtn.addEventListener("contextmenu", e => e.preventDefault());
    exitBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      if (holding) return;
      holding = true;
      holdStart = performance.now();
      if (exitBtn.setPointerCapture && e.pointerId !== undefined) {
        try { exitBtn.setPointerCapture(e.pointerId); } catch (_) {}
      }
      holdRaf = requestAnimationFrame(stepHold);
    });
    exitBtn.addEventListener("pointerup", cancelHold);
    exitBtn.addEventListener("pointercancel", cancelHold);
    exitBtn.addEventListener("pointerleave", cancelHold);

    window.addEventListener("keydown", e => {
      if (!visible) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat && performance.now() - shownAt > 380) {
          triggerPlayAgain();
        }
      }
    }, true);
  }

  function triggerPlayAgain() {
    const cb = currentOnPlayAgain;
    hide();
    if (typeof cb === "function") cb();
  }

  function show(opts) {
    ensureDOM();
    const o = opts || {};
    roastEl.textContent = nextLine(o.game || "snake");
    if (o.subtitle) {
      subEl.textContent = o.subtitle;
      subEl.style.display = "block";
    } else {
      subEl.textContent = "";
      subEl.style.display = "none";
    }
    const sc = Number(o.score || 0);
    const bs = Math.max(sc, Number(o.best || 0));
    scoreEl.textContent = String(sc);
    bestEl.textContent = String(bs);
    newBestEl.classList.toggle("show", sc > 0 && sc >= bs);

    currentOnPlayAgain = o.onPlayAgain || null;
    shownAt = performance.now();
    visible = true;
    exitFill.style.width = "0%";
    exitLabel.textContent = "Exit";
    root.classList.add("open");
  }

  function hide() {
    if (!root) return;
    visible = false;
    holding = false;
    if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
    exitFill.style.width = "0%";
    exitLabel.textContent = "Exit";
    root.classList.remove("open");
  }

  window.TrayUpGameOver = {
    show,
    hide,
    isOpen: () => visible
  };
})();
