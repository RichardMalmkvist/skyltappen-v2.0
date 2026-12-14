import { fireEvent, render, screen } from '@testing-library/react';
import AdminLoginPage from './AdminLoginPage';

jest.mock('../components/layout/NoiseRevealLogo', () => () => null);

const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ok:true,headers:new Headers({'Content-Type':'application/json'}),json:async () => ({message:'Klart.'})});
});
afterEach(() => {
  window.history.replaceState(null,'','/');
  global.fetch = originalFetch;
});

test('a verification link lets the email recipient choose the password', async () => {
  window.history.replaceState(null,'','/#bekrafta-epost=sample-token');
  render(<AdminLoginPage/>);
  expect(screen.getByRole('heading',{name:'Bekräfta e-postadress'})).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Lösenord',{exact:true}),{target:{value:'ett-nytt-testlosenord'}});
  fireEvent.change(screen.getByLabelText('Bekräfta lösenord'),{target:{value:'ett-nytt-testlosenord'}});
  fireEvent.click(screen.getByRole('button',{name:/^Bekräfta e-postadress/}));
  await screen.findByText('Klart.');
  expect(global.fetch).toHaveBeenCalledWith('/api/account/verify-email',expect.objectContaining({body:JSON.stringify({token:'sample-token',password:'ett-nytt-testlosenord'})}));
  expect(window.location.hash).toBe('');
});

test('registration collects contact details and offers a separate resend form', async () => {
  render(<AdminLoginPage/>);
  fireEvent.click(screen.getByRole('button',{name:'Ansök om konto'}));
  expect(screen.queryByLabelText('Lösenord',{exact:true})).toBeNull();
  fireEvent.change(screen.getByLabelText('Förnamn'),{target:{value:'Test'}});
  fireEvent.change(screen.getByLabelText('Efternamn'),{target:{value:'Konto'}});
  fireEvent.change(screen.getByLabelText('E-postadress'),{target:{value:'test@example.test'}});
  fireEvent.change(screen.getByLabelText('Organisation / verksamhet'),{target:{value:'Test'}});
  fireEvent.click(screen.getByRole('button',{name:/Skicka ansökan/}));
  await screen.findByText('Klart.');
  expect(global.fetch.mock.calls[0][0]).toBe('/api/account/register');
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).not.toHaveProperty('password');
  fireEvent.click(screen.getByRole('button',{name:'Skicka ny verifieringslänk'}));
  fireEvent.click(screen.getByRole('button',{name:/Skicka ny länk/}));
  await screen.findByText('Klart.');
  expect(global.fetch).toHaveBeenLastCalledWith('/api/account/resend-verification',expect.objectContaining({body:JSON.stringify({email:'test@example.test'})}));
});
