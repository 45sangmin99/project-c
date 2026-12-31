import materials from '../../../public/problems/toss-scheduling/manifest.json';
import { getSubmissionFields } from './submission-fields';

export const tossMaterials = materials;
export const tossFields = getSubmissionFields(materials);
