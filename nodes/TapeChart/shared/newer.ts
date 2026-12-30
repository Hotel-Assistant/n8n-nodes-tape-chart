import type { IDataObject } from 'n8n-workflow';

import { toText } from './values';

/** The requests of the three operations that older PMS versions do not have. */
export interface NewerRequest {
	path: string;
	body: IDataObject;
}

/** Everyone is a choice of its own, so nobody notifies the whole hotel by leaving a field empty. */
export type Recipient = { roleId: string } | { userId: string } | { everyone: true };

export const noteRequest = (
	reservationId: string,
	propertyId: string | undefined,
	text: string,
): NewerRequest => ({
	path: `/reservations/${reservationId}/notes`,
	body: { propertyId, text: toText(text, 'Text', 1000) },
});

export const templateRequest = (
	reservationId: string,
	propertyId: string | undefined,
	templateId: string,
): NewerRequest => ({
	path: `/reservations/${reservationId}/messages`,
	body: { propertyId, templateId },
});

export const notificationRequest = (
	propertyId: string | undefined,
	to: Recipient,
	title: string,
	text: string,
	reservationId?: string,
): NewerRequest => ({
	path: '/notifications',
	body: {
		propertyId,
		to,
		title: toText(title, 'Title', 80),
		text: toText(text, 'Text', 300),
		reservationId,
	},
});
