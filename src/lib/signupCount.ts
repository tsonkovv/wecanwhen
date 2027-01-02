"use client";
/**
 * Sign-up funnel (WCW-105, WCW-D84, brain T-030): the same cookieless counter
 * as Free Together (WCW-033, WCW-D49). One number per step per UTC day;
 * nothing about the person, the email, the device or the page is sent, and
 * each step counts at most once per page load.
 *
 *   signup_cta        "Create your free account" tapped on the landing
 *   signup_code_sent  a sign-up code was emailed
 *   signup_done       the code was accepted and the account exists
 *   signup_space      the new account made its first shared space
 *
 * Off until the founders switch it on: counting sign-ups adds a sentence to
 * the privacy page (it follows the same switch) and needs the migration
 * 20261215210000_signup_counts.sql applied on live.
 */
import { countStep } from "./togetherCount";
import { SIGNUP_COUNT_ON, type SignupStep } from "./domain/signupSteps";

export function noteSignupStep(step: SignupStep): void {
  if (SIGNUP_COUNT_ON) countStep(step);
}
