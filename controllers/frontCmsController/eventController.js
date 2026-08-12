import { crudFactory } from '../../utils/crudFactory.js';
import { eventSchema } from '../../models/frontCmsModels/frontCmsModel.js';

const ctrl = crudFactory(eventSchema, 'Event');
export const getAll  = ctrl.getAll;
export const getById = ctrl.getById;
export const update  = ctrl.update;
export const remove  = ctrl.delete;

export const create = async (req, res) => {
  try {
    const db = req.tenant.db;
    let Event;
    try { Event = db.model('Event'); }
    catch { Event = db.model('Event', eventSchema); }

    const data = { ...req.body };
    if (req.file) data.image = req.file.path;

    const event = await Event.create(data);
    res.status(201).json({ success: true, message: 'Event created successfully', data: event });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
