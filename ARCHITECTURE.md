PinChat is a hyper-local, ephemeral, anonymous communication platform designed to bridge the gap between physical proximity and digital connection—without the friction of profiles, follower counts, or permanent digital footprints.

1. Core Concept & Value Proposition
   Traditional social networks connect people based on who they know or who they follow, regardless of distance. PinChat flips that model: it connects people based strictly on where they are right now.

By dropping digital chat rooms ("Pins") onto physical coordinates, PinChat turns any real-world location—a crowded stadium, a university campus, a delayed airport terminal, a coffee shop, or a neighborhood block—into an instant, living community board.

Zero Friction: No sign-ups, phone numbers, or email verifications. Open the app, grant location access, receive a randomized 24-hour persona (e.g., NeonOtter42), and immediately start talking to people standing nearby.

Ephemeral by Design: Every identity, message, and photo self-destructs after 24 hours. Conversations belong to the moment, encouraging authentic, in-the-now interaction without anxiety over permanent history.

Privacy-First: Exact user GPS coordinates are never broadcast to other users; location is used solely to verify proximity and place pins on the map.

2. Target Audience & Primary Use Cases
   Campus & Event Attendees
   Concerts, Festivals & Sports: Fans in the same venue coordinate meetups, share live stage photos, report gate wait times, or discuss plays in real time.

University Campuses: Students drop pins at libraries, dining halls, or quads for spontaneous study groups, campus alerts, or social chatter.

Transit & Urban Commuters
Airports, Train Stations & Traffic: Travelers stuck in delays share real-time terminal updates, gate changes, or roadblock alerts with others caught in the exact same bottleneck.

Neighborhoods & Local Communities
Hyper-Local Discovery: Residents within a 500m or 2km radius ask for immediate recommendations ("Best espresso open right now?"), report lost pets, or share neighborhood safety updates.

Conferences & Hackathons
Networking Without Business Cards: Attendees in the same convention hall spin up topic-specific pins ("AI Track Room B", "Afterparty Lobby") to collaborate and share resources on the fly.

3. User Experience & Core Workflows
   Step 1: Instant Onboarding & Ephemeral Identity
   Upon launching PinChat, users bypass traditional authentication. The app generates a local, 24-hour session token paired with a randomly assigned color avatar and a unique two-word + number handle (from over 158,000 combinations like CosmicFox17). Once the user grants GPS permission, they are dropped directly onto the live map.

Step 2: Spatial Discovery (The Live Map)
The main screen displays a clean, dark-mode-ready interactive map centered on the user's current position, surrounded by pulsing chat pins.

Dynamic Radius Filtering: Users toggle between three proximity rings depending on their environment:

100m (Hyper-Local): Inside the same building, café, or concert stage.

500m (Neighborhood): Surrounding city blocks, parks, or campus zones.

2km (District): Broader town, transit hub, or festival grounds.

Pin Activity Indicators: Pins visually scale or pulse based on active participant count and recent message velocity, helping users spot where the live buzz is happening.

Step 3: Dropping & Joining Pins
Join: Tapping any pin opens a real-time WebSocket chat stream showing active user count, room topic, and the rolling 24-hour message feed.

Create: If no room exists for a specific moment, any user inside the target zone can drop a new pin at their current coordinates with a custom title (e.g., "Gate B12 Delay Lounge").

Step 4: Live In-Room Interaction & Grounded Media
Real-Time Messaging: Sub-second message delivery with clear color-coded anonymous avatars so participants can easily follow multi-person threads.

Live Photo Sharing: Users can snap and share photos directly inside the room. To prevent spoofing or spam from outside the area, photos are stripped of sensitive EXIF metadata, compressed client-side for low data usage, and verified against the room's geographic bounds.

4. Trust, Safety & Moderation Architecture
   Because anonymity can invite abuse if left unchecked, PinChat pairs ephemeral freedom with multi-layered automated and community-driven guardrails:

Client-Side Velocity & Spam Controls: Enforces strict character limits (500 characters) and rate limiting (maximum 5 messages per 10 seconds) before packets ever hit the server.

Automated Toxicity Filtering: Every incoming message passes through a serverless moderation pipeline (scoring toxicity and matching blocklists) in milliseconds—blocking harmful content before it broadcasts to the room.

One-Tap Community Defense: Long-pressing any message allows users to immediately Block the sender (instantly hiding all messages from that session ID) or Report the message (feeding into automated threshold hides and scheduled moderation sweeps).

Hard 24-Hour TTL (Time-To-Live): Database-level TTL policies automatically purge expired messages, uploaded media, and inactive sessions, ensuring no stale or abusive content lingers.

5. Monetization & Growth Strategy
   To keep the core chat experience completely free, fast, and frictionless for everyday users, PinChat can scale through non-intrusive, location-native revenue streams:

Sponsored Event & Venue Pins: Cafés, concert venues, festivals, and local businesses can purchase highlighted, branded pins within their physical radius to host official Q&As, drop flash promo codes, or engage foot traffic.

Extended Pin Lifespan & Customization: Organizers of multi-day conferences or festivals can unlock "Persistent Pins" (lasting 3–7 days instead of 24 hours) with pinned announcements and custom moderators.

Hyper-Local Foot-Traffic Insights (Aggregated & Anonymized): Provide venues and city planners with strictly anonymized, aggregated heatmaps of peak discussion hours and crowd density—zero personal data required.

6. Roadmap: From Prototype to Production
   Phase 1 — Web Prototype (Current): Next.js 16 + Tailwind CSS 4 interactive prototype validating map clustering, radius switching, ephemeral session generation, and real-time chat UX.

Phase 2 — Native Mobile & Live Backend: Porting to React Native (Expo) or Flutter paired with Mapbox GL, Firebase/Supabase real-time WebSockets, geohash proximity indexing, and FCM push notifications for active rooms.

Phase 3 — Campus & Event Launch: Geo-fenced beta rollout targeting dense, high-affinity environments (university campuses, music festivals, and major transit hubs) to spark immediate network density.
