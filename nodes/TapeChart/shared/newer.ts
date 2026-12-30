import type { IDataObject } from 'n8n-workflow';

/**
 * The requests of the three operations that need a newer PMS. The PMS side is still being finished,
 * so their paths and bodies are written here and nowhere else.
 */
export interface NewerRequest {
	path: string;
	body: IDataObject;
}

/** Everyone is a choice of its own, so nobody notifies the whole hotel by leaving a field empty. */
export type Recipient =
	| { kind: 'role'; roleId: string }
	| { kind: 'person'; userId: string }
	| { kind: 'everyone' };

export const noteRequest = (
	reservationId: string,
	propertyId: string | undefined,
	text: string,
): NewerRequest => ({ path: `/reservations/${reservationId}/notes`, body: { propertyId, text } });

export const templateRequest = (
	reservationId: string,
	propertyId: string | undefined,
	templateId: string,
	sendCopy: boolean,
): NewerRequest => ({
	path: `/reservations/${reservationId}/messages`,
	body: { propertyId, templateId, sendCopy: sendCopy || undefined },
});

export const notificationRequest = (
	propertyId: string | undefined,
	recipient: Recipient,
	title: string,
	text: string,
	reservationId?: string,
): NewerRequest => ({
	path: '/notifications',
	body: { propertyId, recipient, title, text, reservationId },
});
