import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { checkoutFieldErrors } from '../../data/publicFormValidation';
import { isRjlEmail, portalOrderEmail } from '../../data/portalOrderEmail';
import RjlEmailInput from './RjlEmailInput';

test('shows the domain and supports typing the name or pasting the whole email', () => {
  function Field() {
    const [email, setEmail] = useState('');
    return <><RjlEmailInput aria-label="Beställarens mejl" value={email} onChange={setEmail}/><output>{email}</output></>;
  }

  render(<Field/>);
  const field = screen.getByRole('textbox', { name: 'Beställarens mejl' });
  expect(screen.getByText('@rjl.se')).toBeTruthy();
  fireEvent.change(field, { target: { value: 'namn' } });
  expect(screen.getByRole('status').textContent).toBe('namn@rjl.se');
  fireEvent.change(field, { target: { value: 'annat.namn@RJL.SE' } });
  expect(field.value).toBe('annat.namn');
  expect(screen.getByRole('status').textContent).toBe('annat.namn@RJL.SE');
});

test('requires the exact RJL domain on both checkout paths', () => {
  for (const purchaserEmail of ['', '@rjl.se', 'namn@example.com', 'namn@rjl.se.example.com']) {
    expect(checkoutFieldErrors({ purchaserEmail }).purchaserEmail).toMatch(/@rjl\.se/);
    expect(checkoutFieldErrors({ purchaserEmail }, {}, { badgeOnly: true }).ordererEmail).toMatch(/@rjl\.se/);
  }
  const orderer = { purchaserEmail: ' Namn@RJL.SE ', ordererEmail: 'kontakt@example.com' };
  expect(portalOrderEmail(orderer)).toBe('namn@rjl.se');
  expect(isRjlEmail(portalOrderEmail(orderer))).toBe(true);
  expect(checkoutFieldErrors(orderer).purchaserEmail).toBeUndefined();
});
