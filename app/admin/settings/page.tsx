export default function AdminSettingsPage() {
  return (
    <>
      <div className="dashboard-heading"><div><span>Institute configuration</span><h1>Settings</h1></div></div>
      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Administrator</h2></div>
          <p className="empty-state">Official administrator identity: greencenter@gmail.com</p>
          <p className="form-note">Passwords must be changed only through the secure authentication provider or the provisioning process.</p>
        </section>
        <section className="dashboard-panel">
          <div className="panel-heading"><h2>Timezone</h2></div>
          <p className="empty-state">Africa/Lagos</p>
        </section>
      </div>
    </>
  );
}
