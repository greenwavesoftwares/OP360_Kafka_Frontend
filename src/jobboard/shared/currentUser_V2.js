import { decryptTokenId } from "../../helper/AuthService";

/** User id of the signed-in user: the encrypted id kept in localStorage, decrypted. */
export function fetchCurrentUser() {
  return decryptTokenId(localStorage.getItem(process.env.REACT_APP_USERID));
}
