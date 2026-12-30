import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';

import { apiRequest, apiRequestList } from '../shared/transport';

function currentProperty(context: ILoadOptionsFunctions): string | undefined {
	const value = context.getCurrentNodeParameter('propertyId', { extractValue: true });
	return typeof value === 'string' && value !== '' ? value : undefined;
}

type Name = (item: IDataObject) => string;

const name: Name = (item) => String(item.name);

async function options(
	context: ILoadOptionsFunctions,
	path: string,
	label: Name = name,
	keep: (item: IDataObject) => boolean = () => true,
	qs: IDataObject = {},
): Promise<INodePropertyOptions[]> {
	const items = await apiRequestList(context, {
		method: 'GET',
		path,
		qs: path === '/properties' ? qs : { propertyId: currentProperty(context), ...qs },
	});
	return items.filter(keep).map((item) => ({ name: label(item), value: String(item.id) }));
}

function matching(list: INodePropertyOptions[], filter?: string): INodeListSearchResult {
	const wanted = filter?.trim().toLowerCase() ?? '';
	return { results: list.filter((option) => option.name.toLowerCase().includes(wanted)) };
}

const PAGE = 50;

/** The two lists too long to read whole are searched by the PMS, a page at a time. */
async function searchPage(
	context: ILoadOptionsFunctions,
	path: string,
	qs: IDataObject,
	label: Name,
	cursor?: string,
): Promise<INodeListSearchResult> {
	const answer = await apiRequest(context, {
		method: 'GET',
		path,
		qs: { ...qs, limit: PAGE, cursor },
	});
	const items = (answer.items ?? []) as IDataObject[];
	return {
		results: items.map((item) => ({ name: label(item), value: String(item.id) })),
		paginationToken: typeof answer.next === 'string' ? answer.next : undefined,
	};
}

const guestName: Name = (guest) =>
	[guest.firstName, guest.lastName].filter((part) => part).join(' ') || 'Guest';

const reservationName: Name = (reservation) =>
	`${reservation.number} · ${guestName((reservation.guest ?? {}) as IDataObject)} · ${reservation.checkIn} – ${reservation.checkOut}`;

const unitName: Name = (unit) => String(unit.number);

/** Marketing needs the consent of the guest, so it is not offered. A translation is chosen by the PMS. */
const canBeSent = (template: IDataObject): boolean =>
	template.kind === 'transactional' && !template.baseTemplateId;

const templateName: Name = (template) => `${template.name} (${template.locale})`;

export const listSearch = {
	async searchProperties(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/properties'), filter);
	},
	async searchRoomTypes(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/room-types'), filter);
	},
	async searchUnits(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/units', unitName), filter);
	},
	async searchServices(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/services'), filter);
	},
	async searchRatePlans(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/rate-plans'), filter);
	},
	async searchTemplates(this: ILoadOptionsFunctions, filter?: string) {
		return matching(await options(this, '/email/templates', templateName, canBeSent), filter);
	},
	async searchReservations(this: ILoadOptionsFunctions, filter?: string, paginationToken?: string) {
		return await searchPage(
			this,
			'/reservations',
			{ propertyId: currentProperty(this), q: filter?.trim() },
			reservationName,
			paginationToken,
		);
	},
	async searchGuests(this: ILoadOptionsFunctions, filter?: string, paginationToken?: string) {
		// the PMS lists guests only by a search word
		const q = filter?.trim() ?? '';
		if (q.length < 2) return { results: [] };
		return await searchPage(this, '/guests', { q }, guestName, paginationToken);
	},
};

export const loadOptions = {
	async getRoomTypes(this: ILoadOptionsFunctions) {
		return await options(this, '/room-types');
	},
	async getUnits(this: ILoadOptionsFunctions) {
		return await options(this, '/units', unitName);
	},
	async getRatePlans(this: ILoadOptionsFunctions) {
		return await options(this, '/rate-plans');
	},
};
