import { useApp } from "../ctx";
import { Heading, Reveal } from "./Motion";

/** Home page block that tells visitors about the private room. */
export default function PrivateTeaser() {
  const { user, isAdmin, openAuth, openChats } = useApp();
  const open = () => { if (!user) openAuth("login", "Log in to chat with Shambhavi", "room"); else openChats(); };
  return (
    <section className="section" id="private">
      <div className="teaser">
        <div>
          <p className="kicker">Chat</p>
          <Heading text="Talk it through, your way." />
          <p className="sub">Say hello in the free Normal chat, or unlock the Private chat for the questions that are too personal for anyone else to read.</p>
          {!isAdmin && <button className="btn solid" style={{ marginTop: 26 }} onClick={open}>{user ? "Open chat" : "Log in to chat"}</button>}
        </div>
        <Reveal>
          <ul className="teaser-list">
            <li><b>Normal chat</b><span>Free. Everyday questions, and share the card you drew.</span></li>
            <li><b>Private chat</b><span>Just the two of you. Open it with chat access, set by the reader.</span></li>
            <li><b>You stay in control</b><span>Privacy blur on a shared screen, and delete a conversation whenever you like.</span></li>
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
