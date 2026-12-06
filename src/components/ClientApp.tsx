"use client";
import dynamic from "next/dynamic";

// The app depends on localStorage, geolocation and Leaflet, so it renders on the client only.
const PinChatApp = dynamic(() => import("./PinChatApp"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-ink">
      <div className="font-display text-2xl font-extrabold tracking-tight text-text">
        Pin<span className="text-accent">Chat</span>
      </div>
    </div>
  ),
});

export default function ClientApp() {
  return <PinChatApp />;
}
