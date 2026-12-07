import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Anchor, ArrowRight, Box, CheckCircle2, CircleHelp, ClipboardList,
  LogOut, MapPin, Menu, MessageSquare, PackageSearch, Plus, RefreshCw,
  ShieldCheck, Trash2, Truck, X,
} from "lucide-react";
import { MapContainer, Marker, Polyline, Popup, TileLayer } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  formatDate, formatDateTime, isSupabaseConfigured, SHIPMENT_STATUSES, supabase,
  type Shipment, type ShipmentEvent, type ShipmentStatus,
} from "./lib";

type Page = "Home" | "Tracking" | "Feedback" | "FAQ" | "Admin";
type FeedbackForm = {
  tracking_code: string; customer_name: string; email: string;
  rating: number; message: string;
};

const faqs = [
  ["How do I track a package?", "Enter the complete, exact tracking code supplied by the sender. The lookup is case-sensitive only if your own codes are case-sensitive; this application trims surrounding spaces."],
  ["Why do I need an exact tracking code?", "Shipment records are not available as a public directory. The tracking lookup requires one exact unique code and returns only the matching shipment."],
  ["Does the map show live GPS?", "The map displays the latest location coordinates saved by the dispatch team. It is not continuous live GPS unless your carrier or operations team regularly sends new coordinates."],
  ["Why is the map unavailable?", "A map pin requires latitude and longitude for a recorded checkpoint. If coordinates have not been entered, the location name and shipment timeline remain available."],
  ["Can my delivery date change?", "Yes. The estimated date is an estimate and may change because of weather, customs, traffic, or operational delays."],
  ["How can I contact support?", "Use the Feedback page to send a message. Include your tracking code if your question relates to a specific shipment."],
];

const markerIcon = L.divIcon({
  className: "shipment-marker",
  html: '<span class="shipment-marker-dot"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

const emptyShipmentForm = {
  tracking_code: "", sender_name: "", recipient_name: "", origin: "",
  destination: "", current_location: "", latitude: "", longitude: "",
  package_summary: "", current_status: "Order Placed" as ShipmentStatus,
  estimated_delivery: "",
};

const emptyCheckpoint = {
  shipment_id: "", status: "In Transit" as ShipmentStatus, location: "",
  latitude: "", longitude: "", note: "",
};

function App() {
  const [page, setPage] = useState<Page>("Home");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [trackingCode, setTrackingCode] = useState("");
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [events, setEvents] = useState<ShipmentEvent[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);

  const [session, setSession] = useState<any>(null);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminTab, setAdminTab] = useState<"Overview" | "Shipments" | "Feedback inbox">("Overview");
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [feedback, setFeedback] = useState<any[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [shipmentForm, setShipmentForm] = useState(emptyShipmentForm);
  const [checkpoint, setCheckpoint] = useState(emptyCheckpoint);

  const [feedbackForm, setFeedbackForm] = useState<FeedbackForm>({
    tracking_code: "", customer_name: "", email: "", rating: 5, message: "",
  });
  const [faqSearch, setFaqSearch] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (page === "Admin" && session) void loadAdminData();
  }, [page, session]);

  function showNotice(message: string, error = false) {
    setNotice(message);
    setNoticeError(error);
  }

  async function lookupShipment(event?: FormEvent) {
    event?.preventDefault();
    setNotice("");
    setShipment(null);
    setEvents([]);
    const exactCode = trackingCode.trim();
    if (!exactCode) {
      showNotice("Enter your exact tracking code to continue.", true);
      return;
    }
    if (!supabase) {
      showNotice("Supabase is not configured. Add the two VITE_SUPABASE environment variables and redeploy.", true);
      return;
    }
    setLookupLoading(true);
    const { data, error } = await supabase.rpc("get_shipment_by_tracking_code", {
      p_tracking_code: exactCode,
    });
    if (error) {
      showNotice(error.message, true);
      setLookupLoading(false);
      return;
    }
    const found = (Array.isArray(data) ? data[0] : data) as Shipment | undefined;
    if (!found) {
      showNotice("No shipment was found for that exact tracking code.", true);
      setLookupLoading(false);
      return;
    }
    setShipment(found);
    const eventResult = await supabase.rpc("get_shipment_events_by_tracking_code", {
      p_tracking_code: exactCode,
    });
    if (eventResult.error) {
      showNotice(eventResult.error.message, true);
    } else {
      setEvents((eventResult.data || []) as ShipmentEvent[]);
    }
    setLookupLoading(false);
  }

  async function loadAdminData() {
    if (!supabase || !session) return;
    setAdminLoading(true);
    const [shipmentResult, feedbackResult] = await Promise.all([
      supabase.from("shipments").select("*").order("updated_at", { ascending: false }),
      supabase.from("feedback_submissions").select("*").order("created_at", { ascending: false }),
    ]);
    if (shipmentResult.error) showNotice(shipmentResult.error.message, true);
    else setShipments((shipmentResult.data || []) as Shipment[]);
    if (feedbackResult.error) showNotice(feedbackResult.error.message, true);
    else setFeedback(feedbackResult.data || []);
    setAdminLoading(false);
  }

  async function submitFeedback(event: FormEvent) {
    event.preventDefault();
    if (!supabase) {
      showNotice("Supabase is not configured. Add your environment variables first.", true);
      return;
    }
    const { error } = await supabase.from("feedback_submissions").insert({
      ...feedbackForm,
      tracking_code: feedbackForm.tracking_code.trim() || null,
      email: feedbackForm.email.trim() || null,
    });
    if (error) {
      showNotice(error.message, true);
      return;
    }
    showNotice("Thank you. Your feedback has been received.");
    setFeedbackForm({ tracking_code: "", customer_name: "", email: "", rating: 5, message: "" });
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return showNotice("Configure Supabase before signing in.", true);
    const { error } = await supabase.auth.signInWithPassword({
      email: adminEmail, password: adminPassword,
    });
    if (error) showNotice(error.message, true);
    else {
      setAdminPassword("");
      showNotice("Signed in. If this account has the admin role, the dashboard will load.");
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) showNotice(error.message, true);
    else {
      setSession(null);
      setShipments([]);
      setFeedback([]);
      showNotice("You have been signed out.");
    }
  }

  async function createShipment(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const code = shipmentForm.tracking_code.trim() ||
      `SHP-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    const latitude = shipmentForm.latitude.trim() ? Number(shipmentForm.latitude) : null;
    const longitude = shipmentForm.longitude.trim() ? Number(shipmentForm.longitude) : null;
    const payload = {
      ...shipmentForm,
      tracking_code: code,
      latitude,
      longitude,
      estimated_delivery: shipmentForm.estimated_delivery || null,
    };
    const { data, error } = await supabase.from("shipments").insert(payload).select("*").single();
    if (error) return showNotice(error.message, true);
    const { error: eventError } = await supabase.from("shipment_events").insert({
      shipment_id: data.id,
      status: data.current_status,
      location: data.current_location,
      latitude,
      longitude,
      note: "Shipment created",
    });
    if (eventError) showNotice(`Shipment created, but initial event failed: ${eventError.message}`, true);
    else showNotice(`Shipment ${code} created.`);
    setShipmentForm(emptyShipmentForm);
    await loadAdminData();
  }

  async function addCheckpoint(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const latitude = checkpoint.latitude.trim() ? Number(checkpoint.latitude) : null;
    const longitude = checkpoint.longitude.trim() ? Number(checkpoint.longitude) : null;
    if ((latitude === null) !== (longitude === null)) {
      return showNotice("Enter both latitude and longitude, or leave both blank.", true);
    }
    const { error: eventError } = await supabase.from("shipment_events").insert({
      shipment_id: checkpoint.shipment_id,
      status: checkpoint.status,
      location: checkpoint.location,
      latitude,
      longitude,
      note: checkpoint.note || null,
    });
    if (eventError) return showNotice(eventError.message, true);
    const { error: updateError } = await supabase.from("shipments").update({
      current_location: checkpoint.location,
      latitude,
      longitude,
      current_status: checkpoint.status,
      updated_at: new Date().toISOString(),
    }).eq("id", checkpoint.shipment_id);
    if (updateError) showNotice(`Event saved, but shipment update failed: ${updateError.message}`, true);
    else showNotice("Checkpoint added and shipment status updated.");
    setCheckpoint(emptyCheckpoint);
    await loadAdminData();
  }

  async function deleteShipment(id: string, code: string) {
    if (!supabase || !window.confirm(`Delete shipment ${code} and its tracking events?`)) return;
    const { error } = await supabase.from("shipments").delete().eq("id", id);
    if (error) showNotice(error.message, true);
    else {
      showNotice(`Shipment ${code} deleted.`);
      await loadAdminData();
    }
  }

  const filteredFaqs = useMemo(
    () => faqs.map((item, index) => ({ item, index }))
      .filter(({ item }) => `${item[0]} ${item[1]}`.toLowerCase().includes(faqSearch.toLowerCase())),
    [faqSearch]
  );

  const navItems: Page[] = ["Home", "Tracking", "Feedback", "FAQ", "Admin"];

  function navigate(next: Page) {
    setPage(next);
    setMobileNavOpen(false);
    setNotice("");
    if (next === "Admin" && session) void loadAdminData();
  }

  function field(
    label: string, value: string, onChange: (value: string) => void,
    type = "text", required = false, placeholder = ""
  ) {
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type={type}
          value={value}
          required={required}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container nav-wrap">
          <button className="brand" onClick={() => navigate("Home")} aria-label="Harborline home">
            <Anchor size={21} /> <span>HARBORLINE</span>
          </button>
          <button className="mobile-menu" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label="Toggle navigation">
            {mobileNavOpen ? <X /> : <Menu />}
          </button>
          <nav className={mobileNavOpen ? "nav-links nav-open" : "nav-links"}>
            {navItems.map((item) => (
              <button key={item} className={page === item ? "nav-link active" : "nav-link"} onClick={() => navigate(item)}>
                {item}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {notice && (
        <div className={`container notice ${noticeError ? "notice-error" : ""}`} role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={16} /></button>
        </div>
      )}

      {!isSupabaseConfigured && (
        <div className="container config-warning">
          Supabase setup required: copy <code>.env.example</code> to <code>.env</code> and add your project URL and anon/publishable key.
        </div>
      )}

      {page === "Home" && (
        <main className="container hero">
          <div className="eyebrow">LOGISTICS · VISIBILITY · CARE</div>
          <h1>Your shipment.<br /><em>Every step</em> in view.</h1>
          <p className="hero-copy">Follow your delivery with clear updates, checkpoint locations, and important milestones from pickup to doorstep.</p>
          <form className="tracking-search" onSubmit={(event) => { setPage("Tracking"); void lookupShipment(event); }}>
            <PackageSearch size={21} />
            <input value={trackingCode} onChange={(event) => setTrackingCode(event.target.value)} placeholder="Enter your tracking number" aria-label="Tracking number" />
            <button className="button-primary" type="submit">Track now <ArrowRight size={16} /></button>
          </form>
          <p className="search-hint">PRIVATE LOOKUP · YOUR EXACT TRACKING CODE IS REQUIRED</p>
          <div className="feature-grid">
            <article className="feature-card"><MapPin /><h3>Location clarity</h3><p>See the latest recorded checkpoint and route context.</p></article>
            <article className="feature-card"><Truck /><h3>Journey milestones</h3><p>Follow each shipment status as it progresses.</p></article>
            <article className="feature-card"><MessageSquare /><h3>Customer care</h3><p>Send feedback or find quick answers when you need them.</p></article>
          </div>
          <div className="home-links">
            <button onClick={() => navigate("Feedback")}>Share feedback <ArrowRight size={15} /></button>
            <button onClick={() => navigate("FAQ")}>Browse FAQs <ArrowRight size={15} /></button>
          </div>
        </main>
      )}

      {page === "Tracking" && (
        <main className="container page-content">
          <div className="eyebrow">SHIPMENT VISIBILITY</div>
          <h1>Track your <em>delivery.</em></h1>
          <form className="tracking-search" onSubmit={lookupShipment}>
            <PackageSearch size={20} />
            <input value={trackingCode} onChange={(event) => setTrackingCode(event.target.value)} placeholder="Enter exact tracking code" aria-label="Exact tracking code" />
            <button className="button-primary" type="submit" disabled={lookupLoading}>{lookupLoading ? "Searching…" : "Find shipment"}</button>
          </form>
          {lookupLoading && <div className="panel loading-panel"><div className="skeleton skeleton-title" /><div className="skeleton" /><div className="skeleton" /></div>}
          {shipment && (
            <>
              <section className="panel shipment-heading">
                <div><div className="eyebrow">TRACKING NUMBER</div><h2>{shipment.tracking_code}</h2><p>Last updated {formatDateTime(shipment.updated_at)}</p></div>
                <span className="status-pill">{shipment.current_status}</span>
              </section>
              <div className="tracking-grid">
                <section className="panel map-panel">
                  <div className="panel-heading"><div><div className="eyebrow">CURRENT CHECKPOINT</div><h2>{shipment.current_location}</h2></div><MapPin /></div>
                  {shipment.latitude !== null && shipment.longitude !== null ? (
                    <MapContainer center={[shipment.latitude, shipment.longitude]} zoom={6} scrollWheelZoom={false} className="shipment-map">
                      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      <Marker position={[shipment.latitude, shipment.longitude]} icon={markerIcon}>
                        <Popup>{shipment.current_status}<br />{shipment.current_location}</Popup>
                      </Marker>
                      {events.filter((event) => event.latitude !== null && event.longitude !== null).length > 1 && (
                        <Polyline positions={events.filter((event) => event.latitude !== null && event.longitude !== null).map((event) => [event.latitude!, event.longitude!])} pathOptions={{ color: "#10b981", weight: 4 }} />
                      )}
                    </MapContainer>
                  ) : <div className="map-fallback"><MapPin /><p>Map coordinates are not available for the latest checkpoint yet.</p></div>}
                  <p className="route-line"><span>{shipment.origin}</span><ArrowRight size={15} /><span>{shipment.destination}</span></p>
                </section>
                <section className="panel overview-panel">
                  <div className="eyebrow">DELIVERY OVERVIEW</div>
                  <h2>{formatDate(shipment.estimated_delivery)}</h2><p className="muted">Estimated delivery</p>
                  <hr />
                  <dl className="details-list">
                    <div><dt>Recipient</dt><dd>{shipment.recipient_name}</dd></div>
                    <div><dt>Sender</dt><dd>{shipment.sender_name}</dd></div>
                    <div><dt>Package</dt><dd>{shipment.package_summary}</dd></div>
                  </dl>
                </section>
              </div>
              <section className="panel timeline-panel">
                <div className="eyebrow">JOURNEY HISTORY</div><h2>Shipment timeline</h2>
                {events.length ? <div className="timeline">{events.map((event) => (
                  <article className="timeline-item" key={event.id}>
                    <span className="timeline-dot" />
                    <div><b>{event.status}</b><p>{event.location}</p>{event.note && <p>{event.note}</p>}<time>{formatDateTime(event.occurred_at)}</time></div>
                  </article>
                ))}</div> : <p className="muted">No tracking milestones have been recorded yet.</p>}
              </section>
            </>
          )}
        </main>
      )}

      {page === "Feedback" && (
        <main className="container page-content narrow-page">
          <div className="eyebrow">CUSTOMER CARE</div><h1>Your voice <em>matters.</em></h1>
          <p className="page-intro">Tell us about your delivery experience. Our team can use your feedback to improve the service.</p>
          <form className="panel form-panel" onSubmit={submitFeedback}>
            {field("Your name", feedbackForm.customer_name, (value) => setFeedbackForm({ ...feedbackForm, customer_name: value }), "text", true, "Full name")}
            {field("Email (optional)", feedbackForm.email, (value) => setFeedbackForm({ ...feedbackForm, email: value }), "email", false, "you@example.com")}
            {field("Tracking code (optional)", feedbackForm.tracking_code, (value) => setFeedbackForm({ ...feedbackForm, tracking_code: value }), "text", false, "SHP-84920")}
            <label className="field"><span>Rating</span><select value={feedbackForm.rating} onChange={(event) => setFeedbackForm({ ...feedbackForm, rating: Number(event.target.value) })}>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} {rating === 1 ? "star" : "stars"}</option>)}</select></label>
            <label className="field"><span>Your message</span><textarea rows={5} required maxLength={5000} value={feedbackForm.message} onChange={(event) => setFeedbackForm({ ...feedbackForm, message: event.target.value })} placeholder="How was your experience?" /></label>
            <button className="button-primary full-button" type="submit">Submit feedback <ArrowRight size={16} /></button>
          </form>
        </main>
      )}

      {page === "FAQ" && (
        <main className="container page-content narrow-page">
          <div className="eyebrow">GOOD TO KNOW</div><h1>Questions, <em>answered.</em></h1>
          <input className="faq-search" value={faqSearch} onChange={(event) => setFaqSearch(event.target.value)} placeholder="Search questions…" aria-label="Search frequently asked questions" />
          <div className="faq-list">
            {filteredFaqs.map(({ item, index }) => (
              <section className="panel faq-item" key={item[0]}>
                <button onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index}><span>{item[0]}</span><span>{openFaq === index ? "−" : "+"}</span></button>
                {openFaq === index && <p>{item[1]}</p>}
              </section>
            ))}
            {!filteredFaqs.length && <p className="muted">No matching questions. Try a different search.</p>}
          </div>
        </main>
      )}

      {page === "Admin" && (
        <main className="container page-content">
          <div className="eyebrow">OPERATIONS CENTRE</div><h1>Dispatch <em>control.</em></h1>
          {!session ? (
            <form className="panel form-panel admin-login" onSubmit={signIn}>
              <ShieldCheck size={28} /><h2>Admin sign in</h2>
              {field("Email", adminEmail, setAdminEmail, "email", true)}
              {field("Password", adminPassword, setAdminPassword, "password", true)}
              <button className="button-primary full-button" type="submit">Sign in securely</button>
              <p className="muted small-note">Only authenticated users with the admin role can access operations data.</p>
            </form>
          ) : (
            <>
              <div className="admin-toolbar"><span>{session.user.email}</span><button className="button-secondary" onClick={signOut}><LogOut size={15} /> Sign out</button></div>
              <div className="admin-tabs">
                {(["Overview", "Shipments", "Feedback inbox"] as const).map((tab) => <button key={tab} className={adminTab === tab ? "selected" : ""} onClick={() => setAdminTab(tab)}>{tab}</button>)}
                <button onClick={loadAdminData}><RefreshCw size={14} /> Refresh</button>
              </div>
              {adminLoading && <p className="muted">Loading operations data…</p>}
              {adminTab === "Overview" && (
                <div className="kpi-grid">
                  {[
                    ["Total shipments", shipments.length],
                    ["In transit", shipments.filter((item) => item.current_status === "In Transit").length],
                    ["Out for delivery", shipments.filter((item) => item.current_status === "Out for Delivery").length],
                    ["Delivered", shipments.filter((item) => item.current_status === "Delivered").length],
                  ].map(([label, value]) => <article className="panel kpi-card" key={label}><span>{label}</span><strong>{value}</strong></article>)}
                </div>
              )}
              {adminTab === "Shipments" && (
                <div className="admin-content-grid">
                  <form className="panel form-panel" onSubmit={createShipment}>
                    <h2><Plus size={18} /> Create shipment</h2>
                    <div className="form-grid">
                      {field("Custom tracking code (optional)", shipmentForm.tracking_code, (v) => setShipmentForm({ ...shipmentForm, tracking_code: v }), "text", false, "Auto-generated if blank")}
                      {field("Sender name", shipmentForm.sender_name, (v) => setShipmentForm({ ...shipmentForm, sender_name: v }), "text", true)}
                      {field("Recipient name", shipmentForm.recipient_name, (v) => setShipmentForm({ ...shipmentForm, recipient_name: v }), "text", true)}
                      {field("Package summary", shipmentForm.package_summary, (v) => setShipmentForm({ ...shipmentForm, package_summary: v }), "text", true)}
                      {field("Origin", shipmentForm.origin, (v) => setShipmentForm({ ...shipmentForm, origin: v }), "text", true)}
                      {field("Destination", shipmentForm.destination, (v) => setShipmentForm({ ...shipmentForm, destination: v }), "text", true)}
                      {field("Current location", shipmentForm.current_location, (v) => setShipmentForm({ ...shipmentForm, current_location: v }), "text", true)}
                      {field("Latitude", shipmentForm.latitude, (v) => setShipmentForm({ ...shipmentForm, latitude: v }), "number")}
                      {field("Longitude", shipmentForm.longitude, (v) => setShipmentForm({ ...shipmentForm, longitude: v }), "number")}
                      {field("Estimated delivery", shipmentForm.estimated_delivery, (v) => setShipmentForm({ ...shipmentForm, estimated_delivery: v }), "date")}
                    </div>
                    <label className="field"><span>Initial status</span><select value={shipmentForm.current_status} onChange={(event) => setShipmentForm({ ...shipmentForm, current_status: event.target.value as ShipmentStatus })}>{SHIPMENT_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
                    <button className="button-primary full-button" type="submit">Create shipment</button>
                  </form>

                  <form className="panel form-panel" onSubmit={addCheckpoint}>
                    <h2><MapPin size={18} /> Add shipment checkpoint</h2>
                    <label className="field"><span>Shipment</span><select required value={checkpoint.shipment_id} onChange={(event) => setCheckpoint({ ...checkpoint, shipment_id: event.target.value })}><option value="">Select a shipment</option>{shipments.map((item) => <option key={item.id} value={item.id}>{item.tracking_code} — {item.recipient_name}</option>)}</select></label>
                    <label className="field"><span>Status</span><select value={checkpoint.status} onChange={(event) => setCheckpoint({ ...checkpoint, status: event.target.value as ShipmentStatus })}>{SHIPMENT_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
                    {field("Location", checkpoint.location, (v) => setCheckpoint({ ...checkpoint, location: v }), "text", true)}
                    <div className="form-grid">
                      {field("Latitude", checkpoint.latitude, (v) => setCheckpoint({ ...checkpoint, latitude: v }), "number")}
                      {field("Longitude", checkpoint.longitude, (v) => setCheckpoint({ ...checkpoint, longitude: v }), "number")}
                    </div>
                    {field("Checkpoint note (optional)", checkpoint.note, (v) => setCheckpoint({ ...checkpoint, note: v }))}
                    <button className="button-primary full-button" type="submit">Save checkpoint</button>
                  </form>
                  <section className="panel register-panel">
                    <h2><ClipboardList size={18} /> Shipment register</h2>
                    {shipments.length ? shipments.map((item) => (
                      <div className="register-row" key={item.id}>
                        <div><b>{item.tracking_code}</b><span>{item.recipient_name} · {item.current_status}</span></div>
                        <button className="icon-danger" onClick={() => void deleteShipment(item.id, item.tracking_code)} aria-label={`Delete ${item.tracking_code}`}><Trash2 size={17} /></button>
                      </div>
                    )) : <p className="muted">No shipments have been created.</p>}
                  </section>
                </div>
              )}
              {adminTab === "Feedback inbox" && (
                <div className="feedback-inbox">
                  {feedback.length ? feedback.map((item) => (
                    <article className="panel feedback-card" key={item.id}>
                      <div className="feedback-card-head"><b>{item.customer_name}</b><span>{item.rating ?? "—"}/5</span></div>
                      <p>{item.message}</p><small>{item.email || "No email"} · {item.tracking_code || "No tracking code"} · {formatDateTime(item.created_at)}</small>
                    </article>
                  )) : <p className="muted">No feedback submissions yet.</p>}
                </div>
              )}
            </>
          )}
        </main>
      )}

      <footer className="site-footer"><div className="container"><span>© {new Date().getFullYear()} Harborline Logistics</span><span>Moving what matters.</span></div></footer>
    </div>
  );
}

export default App;
