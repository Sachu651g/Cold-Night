import React, { useState } from 'react';

const fields = [
  ['shelter', 'Shelter / recipient', 'Cedar Community Shelter', 80],
  ['pickupSite', 'Pickup location', 'East Campus collection desk', 80],
  ['volunteerA', 'Volunteer A', 'Meera Patel', 40],
  ['volunteerB', 'Volunteer B', 'Dev Menon', 40],
];

export function ScenarioForm({ onCreate, pending, error }) {
  const [validation, setValidation] = useState('');
  return <form className="scenario-form" id="scenario-form" aria-labelledby="scenario-title" onSubmit={event => {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim().replace(/ +/g, ' ')]));
    if (fields.some(([key]) => !values[key])) return setValidation('Fill in all four fields.');
    if (values.volunteerA.toLowerCase() === values.volunteerB.toLowerCase()) return setValidation('Use two different volunteer names.');
    setValidation('');
    onCreate(values);
  }} onChange={() => validation && setValidation('')}>
    <header>
      <p className="eyebrow">DEMO SETUP / NEW PICKUP</p>
      <h2 id="scenario-title">Custom scenario</h2>
      <p>Use fictional names. This opens a separate pickup with two competing volunteers and the same 24-to-40 blanket simulation.</p>
    </header>
    <fieldset className="scenario-fields" disabled={pending}>
      {fields.map(([key, label, example, maxLength])=><label key={key}>
        {label}<input name={key} required maxLength={maxLength} placeholder={example} autoComplete="off" />
      </label>)}
    </fieldset>
    {(validation || error) && <p role="alert">{validation || error}</p>}
    <div className="actions"><button className="primary" disabled={pending} type="submit">{pending ? 'Opening pickup…' : 'Create scenario'} <span aria-hidden="true">↗</span></button></div>
  </form>;
}
