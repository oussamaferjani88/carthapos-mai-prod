// A beauty salon's export (services + appointments) must pass the integrity check:
// it used to crash on an undefined `hasAppointments`, so a salon could never export.
const { validateReferentialIntegrity } = require('../../pos-template/src/electron/bi/BiValidator.cjs');

describe('BI export integrity check with services and appointments', () => {
  const services = [{ service_id: 1, name: 'Coupe femme' }];

  it('accepts appointments whose service exists', () => {
    expect(validateReferentialIntegrity({ services, appointments: [{ appointment_id: 1, service_id: 1 }] })).toEqual([]);
  });

  it('warns about an appointment whose service is gone', () => {
    const warnings = validateReferentialIntegrity({ services, appointments: [{ appointment_id: 1, service_id: 9 }] });
    expect(warnings).toEqual([expect.stringContaining('appointments: 1 rendez-vous')]);
  });

  it('accepts services without any appointment', () => {
    expect(validateReferentialIntegrity({ services, appointments: [] })).toEqual([]);
  });
});
