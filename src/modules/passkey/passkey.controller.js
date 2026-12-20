import { recordLogin } from "../audit/audit.service.js";
import { startSession } from "../auth/session.service.js";
import {
  getRegistrationOptions,
  verifyRegistration,
  requestPasskeyLink,
  getLinkOptions,
  verifyLink,
  getSignupOptions,
  verifySignup,
  getAuthenticationOptions,
  verifyAuthentication,
  listPasskeys,
  renamePasskey,
  deletePasskey,
} from "./passkey.service.js";

/*
  Cookie options duplicated from the password-auth controller on purpose —
  this module stays self-contained (same pattern as ../google-auth).
*/
const accessCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: 15 * 60 * 1000,
};

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const registrationOptionsController = async (req, res, next) => {
  try {
    const options = await getRegistrationOptions(req.user);

    res.status(200).json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

export const registrationVerifyController = async (req, res, next) => {
  try {
    const { response, name } = req.validatedData;

    const passkey = await verifyRegistration(req.user, response, name);

    res.status(201).json({
      success: true,
      message: "Passkey registered",
      data: passkey,
    });
  } catch (error) {
    next(error);
  }
};

export const linkRequestController = async (req, res, next) => {
  try {
    const { email } = req.validatedData;

    await requestPasskeyLink(email);

    res.status(200).json({
      success: true,
      message: "If an account exists for that email, a link has been sent.",
    });
  } catch (error) {
    next(error);
  }
};

export const linkOptionsController = async (req, res, next) => {
  try {
    const { token } = req.validatedData;

    const options = await getLinkOptions(token);

    res.status(200).json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

export const linkVerifyController = async (req, res, next) => {
  try {
    const { token, response, name } = req.validatedData;

    const { user } = await verifyLink(token, response, name);
    const { accessToken, refreshToken } = await startSession(req, user, "passkey");

    res
      .status(201)
      .cookie("accessToken", accessToken, accessCookieOptions)
      .cookie("refreshToken", refreshToken, refreshCookieOptions)
      .json({
        success: true,
        message: "Passkey added",
        data: user,
      });
  } catch (error) {
    next(error);
  }
};

export const signupOptionsController = async (req, res, next) => {
  try {
    const { email } = req.validatedData;

    const options = await getSignupOptions(email);

    res.status(200).json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

export const signupVerifyController = async (req, res, next) => {
  try {
    const { email, response, name } = req.validatedData;

    const { user } = await verifySignup(email, response, name);
    const { accessToken, refreshToken } = await startSession(req, user, "passkey");

    res
      .status(201)
      .cookie("accessToken", accessToken, accessCookieOptions)
      .cookie("refreshToken", refreshToken, refreshCookieOptions)
      .json({
        success: true,
        message: "Account created",
        data: user,
      });
  } catch (error) {
    next(error);
  }
};

export const authenticationOptionsController = async (req, res, next) => {
  try {
    const options = await getAuthenticationOptions();

    res.status(200).json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

export const authenticationVerifyController = async (req, res, next) => {
  try {
    const { response } = req.validatedData;

    let result;

    try {
      result = await verifyAuthentication(response);
    } catch (error) {
      recordLogin(req, { method: "passkey", success: false, reason: error.message });
      throw error;
    }

    const { user } = result;
    recordLogin(req, { user, method: "passkey", success: true });

    const { accessToken, refreshToken } = await startSession(req, user, "passkey");

    res
      .status(200)
      .cookie("accessToken", accessToken, accessCookieOptions)
      .cookie("refreshToken", refreshToken, refreshCookieOptions)
      .json({
        success: true,
        message: "Passkey login successful",
        data: user,
      });
  } catch (error) {
    next(error);
  }
};

export const listPasskeysController = async (req, res, next) => {
  try {
    const passkeys = await listPasskeys(req.user._id);

    res.status(200).json({ success: true, data: passkeys });
  } catch (error) {
    next(error);
  }
};

export const renamePasskeyController = async (req, res, next) => {
  try {
    const { name } = req.validatedData;

    const passkey = await renamePasskey(req.user._id, req.params.id, name);

    res.status(200).json({
      success: true,
      message: "Passkey renamed",
      data: passkey,
    });
  } catch (error) {
    next(error);
  }
};

export const deletePasskeyController = async (req, res, next) => {
  try {
    await deletePasskey(req.user._id, req.params.id);

    res.status(200).json({ success: true, message: "Passkey deleted" });
  } catch (error) {
    next(error);
  }
};
