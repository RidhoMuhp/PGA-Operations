export interface KanjiReworkItem {
  itemName: string;
  quantity: number;
  quantityUnit: string;
  notes: string;
}

export interface KanjiReworkHandover {
  giver: string;
  receiver: string;
  receiverConfirmed: boolean;
  items: KanjiReworkItem[];
  notes: string;
}
