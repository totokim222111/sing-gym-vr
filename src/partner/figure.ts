import type {Quaternion,Vector3} from 'three';
import type {PartnerTrack} from './track';

/** Whoever moves on the partner's stage. Lengths are in units of that stage, on which the chibi stands .96 tall. */
export interface Figure {
  /** How far the body, and with it every marker for the hands, has gone down. */
  readonly heightOffset:number;
  /** Little stars run along a lane to the chibi. A person of full height gets no lane: it would cross the player's own. */
  readonly lane:boolean;
  /** 1 is the left hand, -1 the right one. */
  wrist(sign:number):Vector3;
  /** Moves a point of the track from the chibi's body to this one. */
  fit?(point:Vector3,sword:boolean):void;
  /** Turns a mitt along the closed hand. With a lightstick `at` moves from the wrist into the grip. */
  fist?(sign:number,turn:Quaternion,at:Vector3,sword:boolean):void;
  update(time:number,beat:number,track:PartnerTrack,toPlayer?:number):void;
  dispose?():void;
}
